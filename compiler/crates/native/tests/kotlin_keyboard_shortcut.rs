//! `.keyboardShortcut` on the Kotlin backend: a plain key and its flags are drawn (`BloomShortcut`); what only the DOM reads (a key sequence,
//! a chord written in the key's text, the focus inside the view) is a problem naming it, not a shortcut that never fires.

#[test]
fn a_shortcut_reports_what_it_does_not_draw() {
    let root = std::env::temp_dir().join(format!("bloom-native-keyboard-shortcut-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Keys");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Keys\",\n  platforms: [.android(26)],\n  targets: [.module(\"Keys\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Keys.bloom"),
        "public struct Keys: View {\n  @State private var n = 0\n  var body: some View {\n    VStack {\n      Text(\"a\").keyboardShortcut(\"j\") { n += 1 }\n      Text(\"b\").keyboardShortcut(\"g h\") { n += 1 }\n      Text(\"c\").keyboardShortcut(\"Mod+K\") { n += 1 }\n      Text(\"d\").keyboardShortcut(\"j\", .scoped) { n += 1 }\n      Text(\"e\").keyboardShortcut(\"+\") { n += 1 }\n    }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    let messages: Vec<&str> = problems.iter().map(|p| p.message.as_str()).collect();
    assert_eq!(
        messages,
        [
            "kotlin-compose: `.keyboardShortcut` with a key sequence or a chord written in its text is not supported by this backend yet",
            "kotlin-compose: `.keyboardShortcut` with a key sequence or a chord written in its text is not supported by this backend yet",
            "kotlin-compose: `.keyboardShortcut` with `.scoped` (a panel's focus) is not supported by this backend yet",
        ],
    );
    // The plain keys, the lone `+` among them, are shortcuts running their closures.
    let kotlin: String = files.iter().map(|f| f.text.as_str()).collect();
    assert_eq!(kotlin.matches("BloomShortcut(").count(), 2, "{kotlin}");
}
