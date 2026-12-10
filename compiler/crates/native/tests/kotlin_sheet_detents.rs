//! A `BottomSheet`'s detents on the Kotlin backend: `.presentationDetents([.medium, .large, .fraction(0.3), .height(240)],
//! selection: $detent)` as the runtime's `SheetDetent`s, and the standard library's `PresentationDetent` binding seen as one.

fn emit(tag: &str, source: &str) -> (String, Vec<String>) {
    let root = std::env::temp_dir().join(format!("bloom-native-detents-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Sheets");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Sheets\",\n  platforms: [.android(26)],\n  targets: [.module(\"Sheets\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Sheets.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    (
        files.iter().map(|f| f.text.clone()).collect::<Vec<_>>().join("\n"),
        problems.into_iter().map(|p| p.message).collect(),
    )
}

#[test]
fn a_sheet_rests_at_its_detents_and_writes_the_one_it_settles_on() {
    let source = r#"public struct Sheets: View {
  @State var open = false
  @State var detent: PresentationDetent = .medium
  var body: some View {
    VStack { Text("x") }
      .sheet(open, {
        BottomSheet { Text("replies") }
          .presentationDetents([.fraction(0.3), .medium, .large, .height(240)], selection: $detent)
      }, { onDismiss: { open = false } })
  }
}"#;
    let (text, problems) = emit("selection", source);
    assert!(problems.is_empty(), "{problems:?}");
    let (_, sheet) = text.split_once("BloomSheet(open = open, ").expect("native sheet");
    assert!(
        sheet.contains(
            "detents = listOf(SheetDetent.Fraction((0.3).toFloat()), SheetDetent.Medium, SheetDetent.Large, SheetDetent.Height(androidx.compose.ui.unit.Dp((240.0).toFloat())))"
        ),
        "{text}"
    );
    assert!(
        sheet.contains("detentSelection = sheetDetentBinding(Binding({ detent }, { detent = it }), { it.kind }, { it.value }) { kind, value -> PresentationDetent(kind = kind, value = value) }"),
        "{text}"
    );
}

#[test]
fn detents_need_no_selection() {
    let source = r#"public struct Sheets: View {
  @State var open = false
  var body: some View {
    VStack { Text("x") }
      .sheet(open, { BottomSheet { Text("share") }.presentationDetents([.medium, .large]) }, { onDismiss: { open = false } })
  }
}"#;
    let (text, problems) = emit("plain", source);
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("detents = listOf(SheetDetent.Medium, SheetDetent.Large)"), "{text}");
    assert!(!text.contains("detentSelection"), "{text}");
}
