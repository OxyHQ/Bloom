//! A struct of one module named as a view of another (an app's `QualityRow` record beside BloomUI's internal `QualityRow` view): a
//! call that skips the struct's defaulted field in the middle (`QualityRow(key:, label:, step:)` past `weight`) names its arguments
//! on Android. The view's props were taken for the struct's fields, no label matched, and every argument went by position: Kotlin
//! put `step` in `weight`'s place (Homiio's `ListingPreview`, 2026-12-19). The web always went by the checker.

use std::path::PathBuf;

const ROWS: &str = r#"struct QualityRow: View {
  let item: String
  let doneLabel: String

  var body: some View { Text(item + doneLabel) }
}

public struct Meter: View {
  public var body: some View { QualityRow(item: "a", doneLabel: "b") }
}
"#;

const APP: &str = r#"public struct QualityRow: Equatable {
  public let key: String
  public let label: String
  public var weight: Int = 1
  public var step: String? = none
}

public func rows() -> [QualityRow] {
  [QualityRow(key: "type", label: "Type", step: "location")]
}

public struct App: View {
  public var body: some View { Text(rows()[0].key) }
}
"#;

#[test]
fn a_struct_named_as_another_modules_view_names_its_arguments_on_android() {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-struct-as-view-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (module, file, text) in [("Rows", "Rows.bloom", ROWS), ("App", "App.bloom", APP)] {
        let dir = root.join("Sources").join(module);
        std::fs::create_dir_all(&dir).expect("module");
        std::fs::write(dir.join(file), text).expect("source");
    }
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"App\",\n  platforms: [.android(26)],\n  app: App(id: \"so.oxy.rows\"),\n  targets: [.module(\"Rows\"), .app(\"App\", dependencies: [\"Rows\"])]\n)\n",
    )
    .expect("manifest");
    let program = bloom_native::load_with_std(&root, &[]).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (emitted, problems) = bloom_native::kotlin::emit_all(&program);
    assert!(problems.is_empty(), "{}", problems[0].render(None));
    let text = emitted.iter().map(|f| f.text.as_str()).collect::<Vec<_>>().join("\n");
    let _ = std::fs::remove_dir_all(&root);
    let at = text.find("fun rows(").unwrap_or_else(|| panic!("rows in:\n{text}"));
    let rows = &text[at..at + text[at..].find("\n}").unwrap_or(text.len() - at)];
    // `step` goes to `step`, by name, never into `weight`'s place.
    assert!(rows.contains("step = \"location\""), "{rows}");
    // The view in the other module keeps its own call.
    assert!(text.contains("QualityRow("), "{text}");
}
