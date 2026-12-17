//! `Locale.localizedString(forCurrencyCode:)` on Kotlin: the standard library's `Locale` method calls the
//! runtime's `currencyNameOf` (`LocalizationExterns.kt`, the JDK's `Currency.getDisplayName`) with the code and the
//! locale's identifier, and its `String?` answer reaches `?? code`.

#[test]
fn a_currency_is_named_by_the_runtime_in_the_locales_language() {
    let root = std::env::temp_dir().join(format!("bloom-native-currency-name-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Money\",\n  platforms: [.android(26)],\n  targets: [.module(\"Money\")]\n)\n",
        ),
        (
            "Sources/Money/Currency.bloom",
            "public struct CurrencyRow: View {\n  let code: String\n  var body: some View {\n    Text(Locale.current.localizedString(forCurrencyCode: code) ?? code)\n  }\n}\n",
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
        text.contains("currencyNameOf(code, this.identifier)")
            || text.contains("currencyNameOf(code, identifier)"),
        "{text}"
    );
    assert!(text.contains("localizedString_0_forCurrencyCode(code) ?: code"), "{text}");
    let externs = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../runtime/android/so/oxy/bloom/std/LocalizationExterns.kt");
    let externs = std::fs::read_to_string(externs).expect("externs");
    assert!(
        externs.contains("internal fun currencyNameOf(code: String, locale: String): String?"),
        "{externs}"
    );
    assert!(externs.contains("java.util.Currency.getInstance(currency)"), "{externs}");
}
