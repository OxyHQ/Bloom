//! `.shrink(.never)` in a column on the Kotlin backend.

/// A column's fixed top and foot around a growing scroller (BloomUI's `SidebarPanel`): `.shrink(.never)` is CSS's `flex-shrink: 0`, a child at
/// its own height even in a smaller window. A weight there split the room left with the scroller (each a third of
/// the panel), and the drawer's destinations were cut to the last third with its foot floating under them. `.shrink(.normal)` keeps its weight.
#[test]
fn a_column_child_that_never_shrinks_takes_no_weight_from_its_growing_sibling() {
    let root = std::env::temp_dir().join(format!("bloom-native-shrink-never-{}", std::process::id()));
    let module = root.join("Sources/Panel");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Panel\",\n  platforms: [.android(26)],\n  targets: [.module(\"Panel\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Panel.bloom"),
        "public struct Panel: View {\n  var body: some View {\n    VStack {\n      Text(\"top\").shrink(.never)\n      ScrollView { Text(\"rows\") }.grow().shrink(.normal)\n      Text(\"foot\").shrink(.never)\n      Text(\"gives way\").shrink(.normal)\n    }\n    .frame(width: .full, height: .full)\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert_eq!(
        text.matches(".weight(1f, fill = false)").count(),
        1,
        "only `.shrink(.normal)` gives way: {text}"
    );
    assert_eq!(text.matches(".weight(1f)").count(), 1, "the scroller grows: {text}");
    assert!(text.contains("Text(\"top\", modifier = Modifier.flexShrink(0f))\n"), "{text}");
    assert!(text.contains("Text(\"foot\", modifier = Modifier.flexShrink(0f))\n"), "{text}");
}
