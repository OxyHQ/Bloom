//! `.border(…).borderStyle(.dashed)` on the native backends, as Gemies' connectors store draws its "custom server" tile (a list row
//! with a dashed outline, React Native's `borderStyle: 'dashed'` in the original). Kotlin hands the style to the border it draws
//! (`bloomBorder(…, style = BorderStyle.dashed)`, `Modifiers.kt`); Swift writes the runtime's `bloomBorderStyle`, which the view's own
//! `.border` reads (`BorderPaint`, `Modifiers.swift`).

fn package(platform: &str) -> std::path::PathBuf {
    let root =
        std::env::temp_dir().join(format!("bloom-native-dashed-{}-{}", platform.len(), std::process::id()));
    let module = root.join("Sources/Tiles");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        format!("let package = Package(\n  name: \"Tiles\",\n  platforms: [{platform}],\n  targets: [.module(\"Tiles\")]\n)\n"),
    )
    .expect("manifest");
    std::fs::write(
        module.join("Tiles.bloom"),
        "public struct Tiles: View {\n  var body: some View {\n    VStack {\n      ListItem(\"Custom server\").border(.border, .thin).borderStyle(.dashed).corner(.lg)\n      VStack { Text(\"x\") }.border(.border, .thin).borderStyle(.dotted)\n    }\n  }\n}\n",
    )
    .expect("source");
    root
}

#[test]
fn kotlin_draws_the_dashed_border() {
    let root = package(".android(26)");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("BorderStyle.dashed"), "{text}");
    assert!(text.contains("BorderStyle.dotted"), "{text}");
}

#[test]
fn swift_draws_the_dashed_border() {
    let root = package(".iOS(17)");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains(".bloomBorderStyle(.dashed)"), "{text}");
    assert!(text.contains(".bloomBorderStyle(.dotted)"), "{text}");
}
