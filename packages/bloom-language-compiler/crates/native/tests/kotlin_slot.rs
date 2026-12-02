//! `Slot()` on the Kotlin backend: the runtime's `Slot()` composable draws the route below the
//! layout (the runtime's side is core42's `slot-kotlin-spec.md`).

#[test]
fn a_layouts_slot_is_the_runtimes_slot() {
    let root = std::env::temp_dir().join(format!("bloom-native-slot-{}", std::process::id()));
    let module = root.join("Sources/Shell");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Shell\",\n  platforms: [.android(26)],\n  targets: [.module(\"Shell\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("SettingsLayout.bloom"),
        "public struct SettingsLayout: Layout {\n  var body: some View {\n    VStack {\n      Text(\"Settings\")\n      Slot()\n    }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("Slot()\n"), "{text}");
    assert!(!text.contains("Embed"), "{text}");
}
