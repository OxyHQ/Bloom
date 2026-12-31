//! `ListItem(…).checkable($picked).selecting(…).selectionLabel(…)` on Kotlin: the runtime's `ListItem` takes the binding, the
//! list's mode and the checkbox's name (`ListItem.kt` draws Bloom's checkbox in the leading box), never reported unsupported.

#[test]
fn a_checkable_list_row_is_drawn_on_kotlin() {
    let root = std::env::temp_dir().join(format!("bloom-native-row-checkable-{}", std::process::id()));
    let module = root.join("Sources/Rows");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Rows\",\n  platforms: [.android(26)],\n  targets: [.module(\"Rows\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Rows.bloom"),
        "public struct Picker: View {\n  @State private var picked = false\n  let selecting: Bool\n\n  var body: some View {\n    VStack {\n      ListItem(\"Ana\").supporting(\"@ana\").prefix(Text(\"A\")).checkable($picked).selecting(selecting).selectionLabel(\"Pick Ana\")\n      ListItem(\"Luis\").checkable($picked).density(selecting ? .spacious : .comfortable)\n    }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("checkable = Binding({ picked }, { picked = it })"), "{text}");
    assert!(text.contains("selecting = selecting"), "{text}");
    assert!(text.contains("selectionLabel = \"Pick Ana\""), "{text}");
    assert!(
        text.contains("density = (if (selecting) ListItemDensity.spacious else ListItemDensity.comfortable)"),
        "{text}"
    );
    assert!(!text.contains("ListItemDensity.valueOf((if"), "{text}");
    assert!(!text.contains("TODO"), "{text}");
}

/// The runtime's row draws the checkbox in the leading box and is the checkbox while a press toggles it.
#[test]
fn the_runtime_row_draws_its_checkbox() {
    let ui =
        std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui");
    let row = std::fs::read_to_string(ui.join("ListItem.kt")).unwrap();
    for part in [
        "checkable: Binding<Boolean>? = null,",
        "val toggles = checkable != null && (selecting || onPress == null)",
        "role = Role.Checkbox",
        "if (prefix == null || checked || selecting) {",
        "Checkbox(checkable, disabled = disabled, accessibilityName = selectionLabel ?: name)",
    ] {
        assert!(row.contains(part), "ListItem.kt lost `{part}`");
    }
}
