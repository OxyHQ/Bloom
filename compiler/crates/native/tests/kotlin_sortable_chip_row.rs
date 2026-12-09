//! `SortableChipRow` on the Kotlin backend: its chips spread from a list are one content drawn in a loop (as a trailing
//! builder's `for`), its callbacks and trailing views are its parameters, and `.disabled` is its own (the chips keep their
//! presses). The runtime keeps the kit's numbers: a 6 dp threshold, chips 8 apart, the dragged one 0.85 opaque.

fn emit(source: &str) -> (String, Vec<String>) {
    // One directory per test: they run in threads of the same process.
    let name = std::thread::current().name().unwrap_or("test").replace("::", "-");
    let root = std::env::temp_dir().join(format!("bloom-native-sortable-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Profile");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Profile\",\n  platforms: [.android(26)],\n  targets: [.module(\"Profile\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Profile.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

#[test]
fn a_row_of_links_is_one_content_with_its_callbacks() {
    let (text, problems) = emit(
        "public struct Link: Equatable {\n  public let id: String\n  public let title: String\n}\n\npublic struct Links: View {\n  @State private var links: [Link] = []\n  @State private var dragging = false\n  let busy: Bool\n  public var body: some View {\n    SortableChipRow(..links.map { link in SortableChip(link.id, link.title, Chip(link.title)) })\n      .onReorder { keys in links = keys.compactMap { key in links.first { $0.id == key } } }\n      .onDragChange { on in dragging = on }\n      .trailing(Button(Text(\"Add\")))\n      .disabled(busy)\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("SortableChipRow(onReorder = { keys ->"), "{text}");
    assert!(text.contains("onDragChange = { on ->"), "{text}");
    assert!(text.contains("trailing = {"), "{text}");
    assert!(text.contains("disabled = busy"), "{text}");
    assert!(!text.contains("bloomDisabled(busy)"), "the chips keep their presses: {text}");
    assert!(text.contains("content = {\n"), "{text}");
    assert!(text.contains("for (link in links) {"), "{text}");
    assert!(text.contains("SortableChip(link.id, link.title, {"), "{text}");
}

#[test]
fn the_runtime_keeps_the_kits_numbers() {
    let source = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/ui/SortableChipRow.kt"),
    )
    .expect("the runtime");
    assert!(source.contains("private const val DRAG_THRESHOLD = 6f"));
    assert!(source.contains("private val SORTABLE_GAP = 8.dp"));
    assert!(source.contains("alpha = 0.85f"));
    assert!(source.contains("CustomAccessibilityAction(\"Move $label earlier\")"));
}
