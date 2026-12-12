//! A sheet's `.presentationDetents` is not drawn on iOS yet: the SwiftUI backend reports it (`bloom check --platform ios` fails),
//! never drops it while the sheet opens at another height.

#[test]
fn presentation_detents_are_reported_on_swiftui() {
    let root = std::env::temp_dir().join(format!("bloom-swift-detents-{}", std::process::id()));
    let module = root.join("Sources/Sheets");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(name: \"Sheets\", platforms: [.iOS(17)], targets: [.module(\"Sheets\")])\n",
    )
    .unwrap();
    std::fs::write(
        module.join("Sheets.bloom"),
        "public struct Sheets: View {\n  @State private var open = false\n  public var body: some View {\n    Text(\"a\").sheet(open, { BottomSheet { Text(\"b\") }.presentationDetents([.medium, .large]) }, { onDismiss: { open = false } })\n  }\n}\n",
    )
    .unwrap();
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (_, problems) = bloom_native::swift::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(
        problems.iter().any(|p| p.message.contains("presentationDetents")),
        "{:?}",
        problems.iter().map(|p| &p.message).collect::<Vec<_>>()
    );
}
