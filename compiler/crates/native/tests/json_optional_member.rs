//! A `JSONValue?` held in a local, tested against `none` and read with `?.` (`input != none && input?.object != none`) on Android: the standard library's extension
//! property, `null` with the value, as the non-optional read and the member chain (`body["input"]?.object`) emit it.
//! The web read it as the TS field `.object` (Gemies' SDK, 2026-12-17); this holds the Kotlin to the same reading.

use std::path::PathBuf;

const SOURCE: &str = r#"public func heldObject(_ body: JSONValue) -> Bool {
  let input = body["input"]
  return input != none && input?.object != none
}

public func chainedObject(_ body: JSONValue) -> Bool {
  return body["input"]?.object != none
}

public struct App: View {
  public var body: some View { Text(heldObject(JSONValue.null) ? "a" : "b") }
}
"#;

#[test]
fn an_optional_json_value_reads_its_extension_property_on_android() {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-json-optional-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/App");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"App\",\n  platforms: [.android(26)],\n  app: App(id: \"so.oxy.json\"),\n  targets: [.app(\"App\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("App.bloom"), SOURCE).expect("source");
    let program = bloom_native::load_with_std(&root, &[]).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (emitted, problems) = bloom_native::kotlin::emit_all(&program);
    assert!(problems.is_empty(), "{}", problems[0].render(None));
    let text = emitted.iter().map(|f| f.text.as_str()).collect::<Vec<_>>().join("\n");
    let _ = std::fs::remove_dir_all(&root);
    let body = |name: &str| {
        let at = text.find(&format!("fun {name}(")).unwrap_or_else(|| panic!("{name} in:\n{text}"));
        let rest = &text[at..];
        rest[..rest.find("\n}").map_or(rest.len(), |end| end + 2)].to_string()
    };
    let held = body("heldObject");
    let chained = body("chainedObject");
    // Kotlin reads the extension through its own `?.`, held or chained: the same member, `null` with the value.
    assert!(held.contains("?.`object`"), "{held}");
    assert!(chained.contains("`object`"), "{chained}");
}
