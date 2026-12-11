//! A `BottomSheet`'s ceiling and scroll on the Kotlin backend.

fn emit(tag: &str, source: &str) -> (String, Vec<String>) {
    let root = std::env::temp_dir().join(format!("bloom-native-sheet-{tag}-{}", std::process::id()));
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
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

/// A comments sheet: as tall as its room up to seven tenths of the window, its body owning its scroll (the list and the composer
/// at its foot), as the DOM draws it.
#[test]
fn a_sheet_takes_its_ceiling_and_its_own_scroll() {
    let source = r#"public struct Sheets: View {
  @State var open = false
  var body: some View {
    VStack { Text("x") }
      .sheet(open, {
        BottomSheet { Text("replies") }
          .sizing(.fill).maxHeightRatio(0.7).scrollable(false)
      }, { onDismiss: { open = false } })
  }
}"#;
    let (text, problems) = emit("ceiling", source);
    assert!(problems.is_empty(), "{problems:?}");
    let (_, sheet) = text.split_once("BloomSheet(open = open, ").expect("native sheet");
    assert!(sheet.contains("fill = true"), "{text}");
    assert!(sheet.contains("scrollable = false"), "{text}");
    assert!(sheet.contains("maxHeightRatio = (0.7).toFloat()"), "{text}");
}

/// A sheet that grows into a form (Mention's "Add to highlight", content-sized until "New highlight" fills it): `.sizing(cond ? .fill :
/// .content)` fills while the condition holds, either way round, as the web takes it.
#[test]
fn a_sheet_fills_while_its_condition_holds() {
    let source = r#"public struct Sheets: View {
  @State var open = false
  @State var creating = false
  var body: some View {
    VStack { Text("x") }
      .sheet(open, { BottomSheet { Text("highlights") }.sizing(creating ? .fill : .content) }, { onDismiss: { open = false } })
      .sheet(open, { BottomSheet { Text("list") }.sizing(creating ? .content : .fill) }, { onDismiss: { open = false } })
  }
}"#;
    let (text, problems) = emit("choice", source);
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("fill = (creating"), "{text}");
    assert!(text.contains("fill = !(creating"), "{text}");
}
