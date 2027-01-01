//! A pressable stack that reads or asks for its own focus (`.onFocusChange`, `.focused($x)`, `.defaultFocus()`): the press is its focus
//! target, and Compose's focus observer and requester reach only the targets inside them, so they go outside the press whatever order
//! they were written in. A TV's profile tile (`.focusable().defaultFocus(first).onFocusChange { … }.onPress { … }`) heard nothing of
//! its focus and never took the first one.

fn emit(source: &str) -> String {
    // One directory per test: they run in threads of the same process.
    let name = std::thread::current().name().unwrap_or("test").replace("::", "-");
    let root = std::env::temp_dir().join(format!("bloom-native-focus-press-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Tile");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Tile\",\n  platforms: [.android(26)],\n  targets: [.module(\"Tile\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Tile.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.into_iter().map(|p| p.message).collect::<Vec<_>>());
    files.iter().map(|f| f.text.clone()).collect()
}

#[test]
fn a_pressable_stack_hears_and_takes_its_own_focus() {
    let text = emit(
        "public struct Tile: View {\n  @State private var focused = false\n  public var body: some View {\n    VStack(alignment: .center, spacing: .none) {\n      Text(focused ? \"on\" : \"off\")\n    }\n    .focusable()\n    .defaultFocus()\n    .onFocusChange { now in focused = now }\n    .onPress { }\n  }\n}\n",
    );
    // The chain runs over several lines (its closures): Kotlin's order is the text's.
    let press = text.find(".bloomOnPress(").unwrap_or_else(|| panic!("{text}"));
    for own in [".bloomOnFocusChange(", ".bloomDefaultFocus("] {
        let at = text.find(own).unwrap_or_else(|| panic!("{own} in {text}"));
        assert!(at < press, "{own} is outside the press: {text}");
    }
    assert!(!text.contains(".bloomFocusable("), "{text}");
}
