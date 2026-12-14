//! The standard library's `Dialogs`: `confirm(...) async -> Bool` and `alert(...) async`, Bloom's
//! surfaces on TS, seen without an import.

use bloom_lang::{Options, compile};
use std::path::PathBuf;

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("std-dialogs").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

const MANIFEST: &str = r#"let package = Package(
  name: "App",
  platforms: [.android(26), .web],
  targets: [
    .module("Posts"),
  ]
)
"#;

const DELETE: &str = r#"public func deletePost(_ id: String, remove: (String) async -> Void) async -> Bool {
  guard await confirm(title: "Delete post?", message: "This can't be undone.", confirmLabel: "Delete", destructive: true) else {
    return false
  }
  await remove(id)
  await alert(title: "Deleted")
  return true
}
"#;

fn rendered(output: &bloom_lang::Output) -> String {
    output.diagnostics.iter().map(|d| d.rendered.as_str()).collect::<Vec<_>>().join("\n")
}

#[test]
fn confirm_and_alert_are_the_standard_librarys() {
    let root = package("app", &[("Package.bloom", MANIFEST), ("Sources/Posts/Delete.bloom", DELETE)]);
    bloom_lang::stdlib::ensure(&root);
    let path = root.join("Sources/Posts/Delete.bloom");
    let out = compile(DELETE, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(
        out.code.contains("import { confirm, alert } from \"../../.bloom/std/Bloom/Dialogs.bloom\";"),
        "{}",
        out.code
    );
    assert!(
        out.code
            .contains("confirm(\"Delete post?\", \"This can't be undone.\", \"Delete\", undefined, true)"),
        "{}",
        out.code
    );
    let std = root.join(".bloom/std/Bloom");
    let sidecar = std::fs::read_to_string(std.join("system-dialogs.ts")).unwrap();
    // The DOM's own card, nothing of a React kit.
    assert!(
        sidecar.contains("export function dialogConfirm(") && !sidecar.contains("@oxy.so/bloom/"),
        "{sidecar}"
    );
    let module = compile(
        &std::fs::read_to_string(std.join("Dialogs.bloom")).unwrap(),
        &std.join("Dialogs.bloom").to_string_lossy(),
        &Options::default(),
    );
    assert!(module.diagnostics.is_empty(), "{}", rendered(&module));
    assert!(module.code.contains("from \"./system-dialogs\""), "{}", module.code);
}

#[test]
fn confirm_needs_a_title_and_answers_a_bool() {
    let source = "public func ask() async -> String {\n  let ok: Bool = await confirm(message: \"Sure?\")\n  return ok ? \"yes\" : \"no\"\n}\n";
    let root = package("untitled", &[("Package.bloom", MANIFEST), ("Sources/Posts/Ask.bloom", source)]);
    bloom_lang::stdlib::ensure(&root);
    let path = root.join("Sources/Posts/Ask.bloom");
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    assert!(!out.diagnostics.is_empty(), "no title:\n{}", out.code);
}

/// A file's own `confirm` shadows the standard library's.
#[test]
fn a_files_own_confirm_stays_its_own() {
    let source = "func confirm(_ text: String) -> Bool { text.isEmpty }\npublic func ask() -> Bool {\n  confirm(\"Sure?\")\n}\n";
    let root = package("own", &[("Package.bloom", MANIFEST), ("Sources/Posts/Ask.bloom", source)]);
    bloom_lang::stdlib::ensure(&root);
    let path = root.join("Sources/Posts/Ask.bloom");
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(!out.code.contains("std/Bloom/Dialogs"), "{}", out.code);
}

#[test]
fn choose_answers_one_of_three_and_the_dom_draws_three_buttons() {
    let source = "public func leave() async -> String {\n  let answer = await choose(title: \"Save draft?\", message: \"Would you like to save this as a draft to edit later?\", confirmLabel: \"Save draft\", alternateLabel: \"Discard\", cancelLabel: \"Keep editing\", destructiveAlternate: true)\n  return answer == .alternate ? \"discard\" : answer == .confirm ? \"save\" : \"stay\"\n}\n";
    let root = package("choose", &[("Package.bloom", MANIFEST), ("Sources/Posts/Leave.bloom", source)]);
    bloom_lang::stdlib::ensure(&root);
    let path = root.join("Sources/Posts/Leave.bloom");
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("choose(\"Save draft?\""), "{}", out.code);
    let std = root.join(".bloom/std/Bloom");
    let web = std::fs::read_to_string(std.join("system-dialogs.ts")).unwrap();
    assert!(web.contains("export function dialogChoose("), "{web}");
    assert!(!std.join("system-dialogs.web.ts").exists());
}
