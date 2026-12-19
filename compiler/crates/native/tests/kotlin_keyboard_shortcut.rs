//! `.keyboardShortcut` on the Kotlin backend: a plain key and its flags are drawn (`BloomShortcut`), a chord written in the key's text
//! (`"Shift+Enter"`, `"Mod+K"`, the DOM's `chord.ts`) is its key and its flags, and `.scoped` (the focus inside the view: a find bar's
//! Enter and Shift+Enter) is the view's own `bloomScopedShortcut`. A key sequence (`"g h"`) is the DOM's only: a problem naming it, not
//! a shortcut that never fires.

#[test]
fn a_shortcut_draws_its_chord_and_its_scope_and_reports_a_sequence() {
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
        "public struct Keys: View {\n  @State private var n = 0\n  var body: some View {\n    VStack {\n      Text(\"a\").keyboardShortcut(\"j\") { n += 1 }\n      Text(\"b\").keyboardShortcut(\"g h\") { n += 1 }\n      Text(\"c\").keyboardShortcut(\"Mod+K\") { n += 1 }\n      Text(\"d\").keyboardShortcut(\"Shift+Enter\", .scoped, .textFields) { n += 1 }\n      Text(\"e\").keyboardShortcut(\"+\") { n += 1 }\n    }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    let messages: Vec<&str> = problems.iter().map(|p| p.message.as_str()).collect();
    assert_eq!(
        messages,
        [
            "kotlin-compose: `.keyboardShortcut` with a key sequence written in its text is not supported by this backend yet"
        ],
    );
    let kotlin: String = files.iter().map(|f| f.text.as_str()).collect();
    // The plain keys (the lone `+` among them) and the chord, each a shortcut running its closure; `Mod` is `.command`.
    assert_eq!(kotlin.matches("BloomShortcut(").count(), 3, "{kotlin}");
    assert!(kotlin.contains("BloomShortcut(\"K\", command = true, control = false"), "{kotlin}");
    // The scoped chord on its view: Enter with Shift, while the focus is inside it, typing included.
    assert!(
        kotlin.contains(".bloomScopedShortcut(\"Enter\", command = false, control = false, option = false, shift = true, textFields = true"),
        "{kotlin}"
    );
}
