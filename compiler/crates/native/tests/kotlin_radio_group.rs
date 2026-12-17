//! `RadioGroup($choice) { Option(…) }` on the Kotlin backend: the runtime's `RadioGroup` (`RadioGroup.kt`), its options the group's
//! rows (an `Option` in a group draws a radio row, its description under the label and its tint a swatch's colour). Before, Compose had
//! no `RadioGroup` and Homiio's listing report, maintenance request and listing publishing could not build their Android app.

#[test]
fn a_radio_group_is_the_runtimes_and_its_options_are_its_rows() {
    let root = std::env::temp_dir().join(format!("bloom-native-radio-group-{}", std::process::id()));
    let module = root.join("Sources/Choice");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Choice\",\n  platforms: [.android(26)],\n  targets: [.module(\"Choice\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Choice.bloom"),
        "public struct Choice: View {\n  @State var reason: String = \"spam\"\n  @State var color: String = \"blue\"\n  var body: some View {\n    VStack {\n      RadioGroup($reason) {\n        Option(\"spam\", \"Spam\").description(\"Ads or repeated posts\")\n        Option(\"other\", \"Other\").disabled(true)\n      }\n      .style(.card)\n      .size(.sm)\n      RadioGroup($color) {\n        Option(\"blue\", \"Blue\").tint(.primary)\n      }\n      .style(.swatch)\n    }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("RadioGroup("), "{text}");
    assert!(text.contains("style = RadioStyle.card"), "{text}");
    assert!(text.contains("style = RadioStyle.swatch"), "{text}");
    assert!(text.contains("description = \"Ads or repeated posts\""), "{text}");
    assert!(text.contains("tint = Colors.primary"), "{text}");
}
