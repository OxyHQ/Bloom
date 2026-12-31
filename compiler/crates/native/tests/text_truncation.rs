//! `.truncation(…)`: where a text cut by `lines` loses its characters. Compose draws each kind with its own `TextOverflow` (an ellipsis
//! at the start, in the middle or at the end, or none), and a single line cut where its box ends (`clip`) stays one unbroken line, cut
//! mid-word as the web's `nowrap` line is (a TV rail's name as the rail's edge passes over it).

fn emit(source: &str) -> (String, Vec<String>) {
    // One directory per test: they run in threads of the same process.
    let name = std::thread::current().name().unwrap_or("test").replace("::", "-");
    let root = std::env::temp_dir().join(format!("bloom-native-truncation-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Label");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Label\",\n  platforms: [.android(26)],\n  targets: [.module(\"Label\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Label.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

fn runtime(file: &str) -> String {
    std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/ui")
            .join(file),
    )
    .unwrap_or_else(|e| panic!("{file}: {e}"))
}

#[test]
fn compose_cuts_a_text_where_its_truncation_says() {
    let (text, problems) = emit(
        "public struct Label: View {\n  public var body: some View {\n    Text(\"Settings\").lines(1).truncation(.clip)\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("truncation = Truncation.clip"), "{text}");
}

#[test]
fn the_runtimes_text_draws_each_truncation() {
    let tokens = runtime("Tokens.kt");
    for arm in [
        "head -> TextOverflow.StartEllipsis",
        "middle -> TextOverflow.MiddleEllipsis",
        "tail -> TextOverflow.Ellipsis",
        "clip -> TextOverflow.Clip",
    ] {
        assert!(tokens.contains(arm), "Tokens.kt: {arm}");
    }
    let views = runtime("Views.kt");
    // Both of Text's forms (plain and with runs): the tail's ellipsis unless it says otherwise, and one clipped line never wrapped.
    assert_eq!(
        views.matches("overflow = if (lines != null) truncation?.overflow ?: TextOverflow.Ellipsis else TextOverflow.Clip").count(),
        2
    );
    assert_eq!(views.matches("softWrap = !(lines == 1L && truncation == Truncation.clip)").count(), 2);
}
