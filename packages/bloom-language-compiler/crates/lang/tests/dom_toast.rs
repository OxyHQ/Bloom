//! `toast(…)` on the DOM and on React: the DOM draws it with the runtime's own `$toast` (a region of the
//! page's, never React's toaster), React with the language's `toast`; the callable, its typed members, `dismiss`
//! and an `action:` with its `onAction:` are written once for both.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, Renderer, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom_toast").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("Settings"),
  ]
)
"#;

fn dom() -> Options {
    Options { renderer: Renderer::Dom, platform: Some(bloom_lang::Platform::Web), ..Options::default() }
}

const SOURCE: &str = "public struct Saver: View {\n  @State private var undone = 0\n  var body: some View {\n    VStack {\n      Button(\"Save\") { toast(\"Saved\") }\n      Button(\"Fail\") { toast.error(\"Couldn't save\", description: \"Try again later\") }\n      Button(\"Plain\") { toast(\"Plain\", type: \"info\", duration: 5000, id: \"x\") }\n      Button(\"Delete\") { toast(\"Deleted\", action: \"Undo\", onAction: { undone += 1 }) }\n      Button(\"Done\") { toast.dismiss(\"x\") }\n      Button(\"Clear\") { toast.dismiss() }\n    }\n  }\n}\n";

#[test]
fn a_toast_is_the_runtimes_own_on_the_dom_and_the_languages_on_react() {
    let root = package("calls", &[("Package.bloom", MANIFEST), ("Sources/Settings/Saver.bloom", SOURCE)]);
    let path = root.join("Sources/Settings/Saver.bloom");
    let source = std::fs::read_to_string(&path).unwrap();

    let out = compile(&source, &path.to_string_lossy(), &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("$toast"), "{js}");
    assert!(js.contains("$toast(\"Saved\")"), "{js}");
    assert!(js.contains("$toast.error(\"Couldn't save\", { description: \"Try again later\" })"), "{js}");
    assert!(js.contains("$toast(\"Plain\", { type: \"info\", duration: 5000, id: \"x\" })"), "{js}");
    assert!(js.contains("$toast(\"Deleted\", { action: \"Undo\", onAction: "), "{js}");
    assert!(js.contains("$toast.dismiss(\"x\")") && js.contains("$toast.dismiss()"), "{js}");
    // Imported from the DOM runtime, with no React and no language entry.
    assert!(js.contains("@oxy.so/bloom-language/dom\""), "{js}");
    assert!(!js.contains("bloom-language/core") && !js.contains("\"react"), "{js}");

    let react = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(&source, &path.to_string_lossy(), &react);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(
        out.code.contains("toast.error(\"Couldn't save\", { description: \"Try again later\" })"),
        "{}",
        out.code
    );
    assert!(out.code.contains("toast.dismiss()"), "{}", out.code);
    assert!(!out.code.contains("$toast"), "{}", out.code);
}
