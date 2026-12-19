//! `.popover($open, Popover { … })` on the Kotlin backend: the view records where it is (`bloomPopoverAnchor`, its anchor remembered
//! before it) and the runtime's `BloomPopover` is drawn after it, with the binding, side, alignment, offsets, width and label.

fn emit(source: &str) -> (String, Vec<String>) {
    let name = std::thread::current().name().unwrap_or("test").replace("::", "-");
    let root = std::env::temp_dir().join(format!("bloom-native-popover-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Compose");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Compose\",\n  platforms: [.android(26)],\n  targets: [.module(\"Compose\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Box.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

#[test]
fn a_suggestion_list_hangs_over_its_text() {
    let (text, problems) = emit(
        "public struct Box: View {\n  @State var text = \"\"\n  @State var suggesting = false\n  let names: [String]\n  public var body: some View {\n    TextEditor($text, \"What's new?\")\n      .popover($suggesting, Popover {\n        for name in names { Text(name).id(name) }\n      }\n      .side(.top, .start)\n      .sideOffset(.xs)\n      .alignOffset(.sm)\n      .frame(width: \"280\")\n      .label(\"Suggestions\")\n      .testID(\"mentions\"))\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("= rememberBloomPopoverAnchor()"), "{text}");
    assert!(text.contains(".bloomPopoverAnchor(bloomPopover"), "{text}");
    assert!(text.contains("BloomPopover(anchor = bloomPopover"), "{text}");
    assert!(text.contains("presented = Binding({ suggesting }, { suggesting = it })"), "{text}");
    assert!(text.contains("side = \"top\", align = \"start\""), "{text}");
    assert!(text.contains("sideOffset = bloomPopoverDp("), "{text}");
    assert!(text.contains("alignOffset = bloomPopoverDp("), "{text}");
    assert!(text.contains("width = bloomPopoverDp(280.0)"), "{text}");
    assert!(text.contains("label = \"Suggestions\""), "{text}");
    // The anchor is declared before the view that records it, and the popover drawn after it.
    let declared = text.find("= rememberBloomPopoverAnchor()").unwrap();
    let recorded = text.find(".bloomPopoverAnchor(").unwrap();
    let drawn = text.find("BloomPopover(anchor").unwrap();
    assert!(declared < recorded && recorded < drawn, "{text}");
}

#[test]
fn a_view_wide_popover_takes_its_views_width_and_a_plain_one_its_contents() {
    let (wide, problems) = emit(
        "public struct Box: View {\n  @State var text = \"\"\n  @State var open = false\n  public var body: some View {\n    TextEditor($text, \"To\")\n      .popover($open, Popover { Text(\"ada@oxy.so\") }.frame(width: .full))\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(wide.contains("viewWide = true"), "{wide}");
    assert!(!wide.contains("width = bloomPopoverDp"), "{wide}");
    let (plain, problems) = emit(
        "public struct Box: View {\n  @State var open = false\n  public var body: some View {\n    Text(\"Dates\")\n      .popover($open, Popover { Text(\"August\") })\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(!plain.contains("viewWide") && !plain.contains("width ="), "{plain}");
}

#[test]
fn a_popover_of_anything_but_a_popover_is_a_problem() {
    let (_, problems) = emit(
        "public struct Box: View {\n  @State var open = false\n  public var body: some View {\n    Text(\"a\").popover($open, Text(\"b\"))\n  }\n}\n",
    );
    assert!(problems.iter().any(|p| p.contains("Popover")), "{problems:?}");
}
