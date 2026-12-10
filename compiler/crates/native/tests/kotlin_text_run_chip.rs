//! A run of a Text with `.font`, `.background`, `.corner` and `.label` on the Kotlin backend.

/// PostItem's thread chip (native-postitem-10): the run takes its size (`font`) and its highlight
/// (`background`) from the tokens; `.corner` and `.label` are accepted and draw nothing, as on
/// React Native's Android, whose nested Text ignores a radius.
#[test]
fn a_runs_font_and_background_are_its_own_and_corner_and_label_draw_nothing() {
    let root = std::env::temp_dir().join(format!("bloom-native-run-chip-{}", std::process::id()));
    let module = root.join("Sources/Chip");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Chip\",\n  platforms: [.android(26)],\n  targets: [.module(\"Chip\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Chip.bloom"),
        "public struct Chip: View {\n  var body: some View {\n    Text(\"a \", Text(\" 1/3 \").font(\"11\").foregroundStyle(.muted).background(.surface).corner(.full).label(\"Post 1 of 3 in thread\"))\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    let run =
        text.split("TextRun(\" 1/3 \"").nth(1).and_then(|r| r.split("));").next()).expect("the chip's run");
    for part in ["font = fontOfSize(11.0", "color = Colors.muted", "background = Colors.surface"] {
        assert!(run.contains(part), "{part}: {text}");
    }
    assert!(!text.contains("Post 1 of 3"), "{text}");
}
