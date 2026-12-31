//! An app's renderers and values keep their types across module and SwiftUI boundaries.

fn emit(tag: &str, source: &str) -> String {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR"))
        .join(format!("swift-values-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Views");
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Views\",\n  platforms: [.iOS(17)],\n  targets: [.module(\"Views\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Views.bloom"), source).expect("source");
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<&str> = problems.iter().map(|p| p.message.as_str()).collect();
    assert!(problems.is_empty(), "{problems:?}");
    files.into_iter().map(|f| f.text).collect()
}

#[test]
fn a_state_module_can_keep_renderers_without_declaring_a_view() {
    let source = r#"
@MainActor
public final class Registry {
  private var builders: [String: (String) -> View] = [:]
  public func lookup(_ key: String) -> ((String) -> View)? { builders[key] }
}
"#;
    let code = emit("registry", source);
    assert!(code.contains("import protocol SwiftUI.View"), "{code}");
}

#[test]
fn optional_json_and_array_chains_use_the_checked_base() {
    let source = r#"
public struct Record {
  public let result: JSONValue?
  public let rows: [String]?
}
public func file(_ item: Record) -> JSONValue? {
  if item.result != none { return item.result?["filename"] }
  return none
}
public func row(_ item: Record) -> String? {
  if item.rows != none && !item.rows.isEmpty { return item.rows[0] }
  return none
}
public func optionalRow(_ item: Record) -> String? { item.rows?[0] }
public func optional(_ item: Record) -> JSONValue? {
  item.result?["filename"]
}
"#;
    let code = emit("chain", source);
    for expected in [
        r#"item.result!.read("filename")"#,
        "item.rows![0]",
        "item.rows?[0]",
        r#"item.result?.read("filename")"#,
    ] {
        assert!(code.contains(expected), "missing {expected} in {code}");
    }
    assert!(!code.contains("!?"), "{code}");
}

#[test]
fn a_responsive_variant_configures_the_concrete_stack_before_generic_modifiers() {
    let source = r#"
public struct Actions: View {
  public var body: some View {
    HStack(spacing: .sm) { Text("Photo") }
      .frame(width: .full)
      .when(.sm) { v in v.axis(.horizontal).spacing(.xxs) }
  }
}
"#;
    let code = emit("stack", source);
    for part in [".bloomConfigured(", ".axis(.horizontal)", ".spacing(.xxs)", ".bloomFrame("] {
        assert!(code.contains(part), "missing {part} in {code}");
    }
    assert!(code.find(".bloomConfigured(") < code.find(".bloomFrame("), "{code}");
}

#[test]
fn a_rounded_double_is_still_a_double_until_explicit_conversion() {
    let source = r#"
public func whole(_ value: Double) -> Bool { value == value.floor() }
public func ceiling(_ value: Double) -> Double { value.ceil() }
public func trunc(_ value: Double) -> Double { value.truncated() }
"#;
    let code = emit("round", source);
    for expected in ["value.bloomFloor()", "value.bloomCeil()", "value.bloomTruncated()"] {
        assert!(code.contains(expected), "missing {expected} in {code}");
    }
}
