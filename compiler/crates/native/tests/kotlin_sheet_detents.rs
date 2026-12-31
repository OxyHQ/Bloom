//! A `BottomSheet`'s detents on the Kotlin backend: `.presentationDetents([.medium, .large, .fraction(0.3), .height(240)],
//! selection: $detent)` as the runtime's `SheetDetent`s, and the standard library's `PresentationDetent` binding seen as one.

fn program(tag: &str, source: &str) -> bloom_native::Program {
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
    let _ = std::fs::remove_dir_all(&root);
    program
}

fn emit(tag: &str, source: &str) -> (String, Vec<String>) {
    let (files, problems) = bloom_native::kotlin::emit_all(&program(tag, source));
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
    assert!(!text.contains("opener ="), "{text}");
}

#[test]
fn beside_preserves_the_single_opener_compact_sheet_and_close_handler() {
    let source = r#"public struct Sheets: View {
  @State var open = false
  var body: some View {
    VStack { Text("film") }
      .sheet(open == true, {
        BottomSheet { Text("replies") }.presentationDetents([.medium]).scrollable(false)
      }, { beside: true, onDismiss: { open = false } })
  }
}"#;
    let (text, problems) = emit("beside", source);
    assert!(problems.is_empty(), "{problems:?}");
    assert_eq!(text.matches("BloomSheet(").count(), 1, "{text}");
    assert_eq!(text.matches("\"film\"").count(), 1, "{text}");
    let (options, view) = text.split_once("beside = true, opener = {").expect("side by side");
    assert!(options.contains("SheetDetent.Medium") && options.contains("open = false"), "{text}");
    assert!(view.contains("\"film\"") && view.contains("\"replies\""), "{text}");
    let files = bloom_native::swift::emit(&program("beside-swift", source)).expect("Swift sheet");
    let swift = files.iter().map(|file| file.text.as_str()).collect::<String>();
    assert_eq!(swift.matches(".bloomDetachedSheet(").count(), 1, "{swift}");
    assert!(swift.contains("detents: [.medium], scrollable: false, beside: true"), "{swift}");
    assert!(swift.contains("open = false"), "{swift}");
}

#[test]
fn related_uses_one_presenter_with_the_compact_detent_and_dismissal_on_both_backends() {
    let source = r#"public struct Sheets: View {
  @State var open = false
  var body: some View {
    VStack { Text("opener") }
      .sheet(open == true, {
        BottomSheet { Text("replies") }.presentationDetents([.fraction(0.7)]).scrollable(false)
      }, { related: true, onDismiss: { open = false } })
  }
}"#;
    let (text, problems) = emit("related", source);
    assert!(problems.is_empty(), "{problems:?}");
    assert_eq!(text.matches("BloomSheet(").count(), 1, "{text}");
    assert_eq!(text.matches("\"opener\"").count(), 1, "{text}");
    let (options, view) = text.split_once("related = true, opener = {").expect("adaptive sheet");
    assert!(options.contains("SheetDetent.Fraction((0.7).toFloat())"), "{text}");
    assert!(options.contains("open = false"), "{text}");
    assert!(view.contains("\"opener\"") && view.contains("\"replies\""), "{text}");
    let files = bloom_native::swift::emit(&program("related-swift", source)).expect("Swift sheet");
    let swift = files.iter().map(|file| file.text.as_str()).collect::<String>();
    assert_eq!(swift.matches(".bloomDetachedSheet(").count(), 1, "{swift}");
    assert!(swift.contains("detents: [.fraction(0.7)], scrollable: false, related: true"), "{swift}");
    assert!(swift.contains("open = false"), "{swift}");
}
