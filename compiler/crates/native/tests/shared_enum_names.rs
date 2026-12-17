//! Two modules that each declare an enum of the same name with different cases (oxy's `LinkFormResult` in OxyAccountCenter,
//! `.save(url:title:)` and `.remove`, and Orbit's in CatalogKit, `.ok(fields:)` and `.refused(errors:)`): a file's patterns and
//! constructions use the cases of the enum its checker resolved the name to, not whichever declaration was collected last
//! (OxyHQ/Peable#370, where `if case let .ok(fields) = result` came out as `s2 == LinkFormResult.Ok` and an unbound `fields`).

#[test]
fn an_enum_name_two_modules_declare_is_the_one_the_file_sees() {
    let root = std::env::temp_dir().join(format!("bloom-native-shared-enums-{}", std::process::id()));
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Shared\",\n  platforms: [.android(26)],\n  targets: [.module(\"Forms\"), .module(\"Account\"), .module(\"Host\", dependencies: [\"Forms\"])]\n)\n",
        ),
        (
            "Sources/Forms/LinkForm.bloom",
            "public enum LinkFormResult {\n  case ok(fields: [String: String])\n  case refused(errors: [String: String])\n}\n\npublic func linkBodyOf(_ result: LinkFormResult) -> [String: String]? {\n  if case let .ok(fields) = result { return fields }\n  return none\n}\n\npublic func refuse() -> LinkFormResult {\n  .refused(errors: [:])\n}\n",
        ),
        (
            "Sources/Account/Profile.bloom",
            "public enum LinkFormResult {\n  case save(url: String, title: String)\n  case remove\n}\n\npublic func removing() -> LinkFormResult {\n  .remove\n}\n",
        ),
        (
            "Sources/Host/Host.bloom",
            "import Forms\n\npublic func errorsOf(_ result: LinkFormResult) -> [String: String] {\n  switch result {\n  case .ok: return [:]\n  case .refused(let errors): return errors\n  }\n}\n",
        ),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let file = |stem: &str| {
        files
            .iter()
            .find(|f| f.path.file_stem().is_some_and(|s| s == stem))
            .map(|f| f.text.clone())
            .unwrap_or_else(|| panic!("no {stem}.kt"))
    };
    let forms = file("LinkForm");
    assert!(forms.contains("is LinkFormResult.Ok"), "{forms}");
    assert!(forms.contains("val fields = s"), "{forms}");
    assert!(forms.contains("LinkFormResult.Refused(errors = "), "{forms}");
    assert!(!forms.contains("== LinkFormResult.Ok"), "{forms}");
    let host = file("Host");
    assert!(host.contains("is LinkFormResult.Refused"), "{host}");
    let profile = file("Profile");
    assert!(profile.contains("LinkFormResult.Remove"), "{profile}");
}
