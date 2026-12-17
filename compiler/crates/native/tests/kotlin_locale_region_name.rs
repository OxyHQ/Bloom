//! `Locale.localizedString(forRegionCode:)` on Kotlin: the standard library's `Locale` method calls the
//! runtime's `regionNameOf` (`LocalizationExterns.kt`, the JDK's `getDisplayCountry`) with the code and the
//! locale's identifier, and its `String?` answer reaches `?? code`.

#[test]
fn a_region_is_named_by_the_runtime_in_the_locales_language() {
    let root = std::env::temp_dir().join(format!("bloom-native-region-name-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Jobs\",\n  platforms: [.android(26)],\n  targets: [.module(\"Jobs\")]\n)\n",
        ),
        (
            "Sources/Jobs/Where.bloom",
            "public struct Where: View {\n  let country: String\n  var body: some View {\n    Text(Locale.current.localizedString(forRegionCode: country) ?? country)\n  }\n}\n",
        ),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load_with_std(&root, &["Localization"])
        .unwrap_or_else(|p| panic!("{:?}", p.iter().map(|p| &p.message).collect::<Vec<_>>()));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(
        text.contains("regionNameOf(code, this.identifier)")
            || text.contains("regionNameOf(code, identifier)"),
        "{text}"
    );
    // `Locale` has two `localizedString` overloads (`forRegionCode:`, `forCurrencyCode:`), so Kotlin names each by its label.
    assert!(text.contains("localizedString_0_forRegionCode(") && text.contains("?: country"), "{text}");
}
