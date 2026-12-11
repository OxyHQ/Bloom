//! `view.overlay(other, .top)` on the Kotlin backend: `other` drawn over a view value at an alignment, sized by it and taking no room
//! (`BloomOverlay`), as the web draws it. It was a `.bloomOverlay(…)` modifier the runtime does not have, so an app wrote a `ZStack` on
//! Android and `.overlay` on the web (Mention's terms notice over its shell).

#[test]
fn an_overlay_on_a_view_value_is_drawn_over_it() {
    let root = std::env::temp_dir().join(format!("bloom-native-overlay-{}", std::process::id()));
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Overlay\",\n  platforms: [.android(26)],\n  targets: [.module(\"Screens\")]\n)\n",
        ),
        (
            "Sources/Screens/Root.bloom",
            "public struct Root: View {\n  let shell: View\n  var body: some View {\n    VStack {\n      shell.overlay(Text(\"Notice\"), .top)\n    }\n  }\n}\n",
        ),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load(&root);
    let _ = std::fs::remove_dir_all(&root);
    let program =
        program.unwrap_or_else(|p| panic!("{:?}", p.iter().map(|p| &p.message).collect::<Vec<_>>()));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let root = files.iter().find(|f| f.text.contains("fun Root(")).expect("Root's file");
    assert!(root.text.contains("BloomOverlay(Align.top, overlay = {"), "{}", root.text);
    assert!(root.text.contains("Text(\"Notice\")"), "{}", root.text);
    assert!(root.text.contains("shell()"), "{}", root.text);
    assert!(!root.text.contains("bloomOverlay"), "{}", root.text);
}
