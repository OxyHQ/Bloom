//! A sheet presented by a `Group` on the Kotlin backend.

/// `Group { button; … }.sheet(open, …)` (Oxy's account button: its row, its dialog, and the sheet a phone opens): the group has no box,
/// but its sheet needs none; it is drawn after the group's views. The emitter dropped it, and the account button of Mention's drawer
/// opened nothing on Android.
#[test]
fn a_group_presents_its_sheet() {
    let root = std::env::temp_dir().join(format!("bloom-native-group-sheet-{}", std::process::id()));
    let module = root.join("Sources/Account");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Account\",\n  platforms: [.android(26)],\n  targets: [.module(\"Account\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Account.bloom"),
        "public struct Account: View {\n  @State private var open: Bool = false\n  var body: some View {\n    Group {\n      Button(Text(\"Nate\")).onPress { open = true }\n      Text(\"menu\")\n    }\n    .sheet(open, { Text(\"accounts\") }, { onDismiss: { open = false } })\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    let sheet = text.find("BloomSheet(").unwrap_or_else(|| panic!("the group's sheet: {text}"));
    assert!(text[sheet..].contains("Text(\"accounts\""), "{text}");
    assert!(text.find("Text(\"menu\"").is_some_and(|menu| menu < sheet), "after the group's views: {text}");
}
