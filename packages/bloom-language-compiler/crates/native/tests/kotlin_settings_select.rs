//! A controlled settings field and a caller's own view survive a row's trailing slot.

#[test]
fn a_settings_rows_slot_draws_its_choice_and_its_hosted_view() {
    let root = std::env::temp_dir().join(format!("bloom-native-settings-select-{}", std::process::id()));
    let module = root.join("Sources/SettingsExample");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(root.join("Package.bloom"), include_str!("data/settings-select/Package.bloom")).unwrap();
    std::fs::write(
        module.join("ChoiceSettings.bloom"),
        include_str!("data/settings-select/Sources/SettingsExample/ChoiceSettings.bloom"),
    )
    .unwrap();
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    std::fs::remove_dir_all(root).unwrap();
    assert!(problems.is_empty(), "{problems:?}");
    let rendered: String = files.iter().map(|f| f.text.as_str()).collect();
    assert!(
        rendered.contains("SettingsSelect(\"Language\", Binding({ value }, onChange), items = choices"),
        "{rendered}"
    );
    assert!(rendered.contains("itemValue = { it.value }, itemLabel = { it.label }"), "{rendered}");
    assert!(rendered.contains("GroupedSection(separator = GroupedSeparator.line,"), "{rendered}");
    for variant in ["space", "none"] {
        assert!(
            rendered.contains(&format!("GroupedSection(separator = GroupedSeparator.{variant})")),
            "{rendered}"
        );
    }
    assert!(rendered.contains("disabled = locked"), "{rendered}");
    assert!(rendered.contains("extra()"), "{rendered}");
    assert!(rendered.contains("items = emptyList<String>()"), "{rendered}");
    assert!(rendered.contains("items = listOf(\"a\", \"b\").map"), "{rendered}");
}
