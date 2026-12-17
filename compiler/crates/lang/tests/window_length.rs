//! `.frame(height: .window(0.75))` on the web: that share of the window's height as CSS's dynamic viewport (`75dvh`), a computed share as
//! its percentage; a width, or a share outside 0…1, is refused (B0502) with the way out.

use bloom_lang::{Options, Platform, compile};

const MANIFEST: &str = "let package = Package(\n  name: \"App\",\n  targets: [\n    .app(\"App\", dependencies: [\"Model\"]),\n    .module(\"Model\"),\n  ]\n)\n";

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("window-length").join(name);
    let _ = std::fs::remove_dir_all(&root);
    let path = root.join("Sources/Model/Board.bloom");
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(root.join("Package.bloom"), MANIFEST).unwrap();
    std::fs::write(&path, source).unwrap();
    compile(source, &path.to_string_lossy(), &Options { platform: Some(Platform::Web), ..Options::default() })
}

#[test]
fn a_share_of_the_window_s_height_is_dynamic_viewport_height() {
    let out = build(
        "ok",
        "public struct Board: View {\n  let share: Double\n  public var body: some View {\n    VStack {\n      Text(\"Map\").frame(height: .window(0.75))\n      Text(\"List\").frame(minHeight: .window(share), maxHeight: .window(1))\n      Text(\"Seven\").frame(height: .window(0.07))\n    }\n  }\n}\n",
    );
    let errors: Vec<_> =
        out.diagnostics.iter().filter(|d| d.severity == bloom_lang::Severity::Error).collect();
    assert!(errors.is_empty(), "{errors:#?}");
    for expected in ["\"75dvh\"", "* 100}dvh`", "\"100dvh\"", "\"7dvh\""] {
        assert!(out.code.contains(expected), "{expected} in:\n{}", out.code);
    }
}

#[test]
fn a_window_share_is_a_height_from_0_to_1() {
    let out = build(
        "refused",
        "public struct Board: View {\n  public var body: some View {\n    VStack {\n      Text(\"Wide\").frame(width: .window(0.5))\n      Text(\"Tall\").frame(height: .window(1.5))\n    }\n  }\n}\n",
    );
    let codes: Vec<String> = out.diagnostics.iter().map(|d| format!("{} {}", d.code, d.message)).collect();
    assert!(
        codes.iter().any(|d| d.starts_with("B0502") && d.contains("`width:` is no height")),
        "{codes:#?}"
    );
    assert!(
        codes.iter().any(|d| d.starts_with("B0502") && d.contains("`.window(1.5)` is no share")),
        "{codes:#?}"
    );
}
