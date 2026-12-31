//! `.caret($at)` and `.onKeyCommand { key in … }` on the Kotlin backend: the caret's binding and the key handler as the text
//! field's and the editor's parameters.

fn package(source: &str) -> std::path::PathBuf {
    let name = std::thread::current().name().unwrap_or("test").replace("::", "-");
    let root = std::env::temp_dir().join(format!("bloom-native-text-caret-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Compose");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Compose\",\n  platforms: [.android(26)],\n  targets: [.module(\"Compose\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Compose.bloom"), source).expect("source");
    root
}

const SOURCE: &str = "public struct Box: View {\n  @State private var text = \"\"\n  @State private var at = 0\n  @State private var open = false\n  public var body: some View {\n    VStack {\n      TextEditor($text, \"Post\")\n        .caret($at)\n        .onKeyCommand { key in\n          if !open { return false }\n          return key == \"ArrowDown\" || key == \"Enter\"\n        }\n      Search($text).caret($at)\n      TextField($text, \"Search\").caret($at).onKeyCommand { key in key == \"Escape\" }\n    }\n  }\n}\n";

#[test]
fn the_caret_and_the_key_commands_are_the_fields_parameters() {
    let root = package(SOURCE);
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<String> = problems.into_iter().map(|p| p.message).collect();
    assert!(problems.is_empty(), "{problems:?}");
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert_eq!(text.matches("caret = Binding({ at }, { at = it })").count(), 3, "{text}");
    assert_eq!(text.matches("onKeyCommand = ").count(), 2, "{text}");
}
