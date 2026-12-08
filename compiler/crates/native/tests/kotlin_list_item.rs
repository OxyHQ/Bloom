//! Bloom's `ListItem` on the Kotlin backend.

/// A list row's swipe and row actions, its selection and its link are not drawn on Kotlin yet: each
/// is a problem naming it, not a parameter kotlinc would reject.
#[test]
fn a_list_row_reports_what_it_does_not_draw() {
    let root = std::env::temp_dir().join(format!("bloom-native-list-item-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Rows");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Rows\",\n  platforms: [.android(26)],\n  targets: [.module(\"Rows\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Rows.bloom"),
        "public struct Rows: View {\n  var body: some View {\n    ListItem(\"Inbox\").link(\"/inbox\").selecting(true)\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (_, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    let messages: Vec<&str> = problems.iter().map(|p| p.message.as_str()).collect();
    assert_eq!(
        messages,
        [
            "kotlin-compose: a list row's `.link` is not supported by this backend yet",
            "kotlin-compose: a list row's `.selecting` is not supported by this backend yet",
        ],
    );
}
