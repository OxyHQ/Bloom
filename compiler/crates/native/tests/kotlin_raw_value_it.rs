//! `Kind(rawValue: $0)` inside a closure on the Kotlin backend.

/// The case lookup names its own parameter: with an implicit `it`, the lookup's `it` shadowed the
/// closure's `$0` (`firstOrNull { it.rawValue == it }`), so every case was compared with itself
/// and the result was silently wrong (native-postitem-9's post kinds).
#[test]
fn a_raw_value_lookup_in_a_closure_keeps_the_closures_argument() {
    let root = std::env::temp_dir().join(format!("bloom-native-raw-it-{}", std::process::id()));
    let module = root.join("Sources/Kinds");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Kinds\",\n  platforms: [.android(26)],\n  targets: [.module(\"Kinds\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Kinds.bloom"),
        "public enum Kind: String {\n  case a, b\n}\npublic func kindOf(_ raw: String?) -> Kind? {\n  raw.flatMap { Kind(rawValue: $0) }\n}\npublic func kinds(_ names: [String]) -> [Kind] {\n  names.compactMap { Kind(rawValue: $0) }\n}\npublic func named(_ s: String) -> Kind? {\n  Kind(rawValue: s)\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(!text.contains("it.rawValue"), "{text}");
    for line in text.lines().filter(|l| l.contains("Kind.entries.firstOrNull")) {
        // `{ entryN -> entryN.rawValue == <arg> }`: the parameter is named and is not the argument.
        let body = line.split("firstOrNull {").nth(1).expect("lookup");
        let param = body.trim().split(" ->").next().expect("param").trim();
        assert!(param.starts_with("entry"), "{line}");
        assert!(body.contains(&format!("{param}.rawValue == ")), "{line}");
        assert!(!body.contains(&format!("== {param}")), "{line}");
    }
    assert!(text.contains(".rawValue == it }"), "{text}");
    assert!(text.contains(".rawValue == s }"), "{text}");
}
