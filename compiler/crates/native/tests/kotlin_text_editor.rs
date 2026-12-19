//! An explicit row count caps the visible editor, not the draft. Omitting autoResize's cap is
//! distinct from leaving the modifier off (fixed rows).
#[test]
fn emits_bounded_and_unbounded_multiline_fields() {
    let root = std::env::temp_dir().join(format!("bloom-kotlin-text-editor-{}", std::process::id()));
    let dir = root.join("Sources/Editors");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        r#"let package = Package(name: "Editors", platforms: [.android(26)], targets: [.module("Editors")])"#,
    )
    .unwrap();
    std::fs::write(
        dir.join("Editors.bloom"),
        r#"public struct Editors: View {
        @State var draft: String = ""
        let limit: Int
        let locked: Bool
        var body: some View { VStack {
            TextEditor($draft, "Draft").placeholder("Message").rows(1).autoResize(limit).disabled(locked)
            TextEditor($draft).rows(2).autoResize()
            TextEditor($draft).rows(3)
        } }
    }"#,
    )
    .unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, issues) = bloom_native::kotlin::emit_all(&app);
    std::fs::remove_dir_all(root).unwrap();
    assert!(issues.is_empty(), "{issues:?}");
    let code: String = files.iter().map(|f| f.text.as_str()).collect();
    let fields: Vec<_> = code.lines().filter(|s| s.contains("TextEditor(Binding")).collect();
    assert_eq!(fields.len(), 3, "{code}");
    for arg in
        ["\"Draft\"", "placeholder = \"Message\"", "rows = 1L", "autoResize = limit", "disabled = locked"]
    {
        assert!(fields[0].contains(arg), "{code}");
    }
    assert!(fields[1].contains("autoResize = Long.MAX_VALUE"), "{code}");
    assert!(!fields[2].contains("autoResize"), "{code}");
}

/// An editor typed in as the words it makes (a story's text tool): its size and face are one style as a text's are, and its
/// alignment, ink and shadow reach the words typed, not a wrapper around them.
#[test]
fn emits_a_styled_editor() {
    let root = std::env::temp_dir().join(format!("bloom-kotlin-text-editor-styled-{}", std::process::id()));
    let dir = root.join("Sources/Editors");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        r#"let package = Package(name: "Editors", platforms: [.android(26)], targets: [.module("Editors")])"#,
    )
    .unwrap();
    std::fs::write(
        dir.join("Editors.bloom"),
        r#"public struct Editors: View {
        @State var draft: String = ""
        let align: TextAlign
        var body: some View { VStack {
            TextEditor($draft).font("28").font(.mono).weight(.bold).foregroundStyle(.white).textAlign(align).textShadow("0 1px 2px rgb(0 0 0 / 0.8)").background(.transparent).frame(width: .fit)
            TextEditor($draft).font(.lg).textAlign(.center)
        } }
    }"#,
    )
    .unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, issues) = bloom_native::kotlin::emit_all(&app);
    std::fs::remove_dir_all(root).unwrap();
    assert!(issues.is_empty(), "{issues:?}");
    let code: String = files.iter().map(|f| f.text.as_str()).collect();
    let fields: Vec<_> = code.lines().filter(|s| s.contains("TextEditor(Binding")).collect();
    assert_eq!(fields.len(), 2, "{code}");
    for arg in [
        "fit = true",
        "font = fontOfSize(28.0).inFace(TextFace.mono)",
        "weight = ",
        "foreground = ",
        "textAlign = align",
        "textShadow = TextShadowSpec(",
    ] {
        assert!(fields[0].contains(arg), "{arg}: {code}");
    }
    assert_eq!(fields[0].matches("font = ").count(), 1, "{code}");
    assert!(
        fields[1].contains("textAlign = TextAlignment.center") && !fields[1].contains("fit = "),
        "{code}"
    );
}

/// `.size(.sm)` on an editor is its rung (the DOM's `.bl-tf-sm`), which Compose's `TextEditor` takes and turns into the room beside its
/// text (`editorInset`: 8, 10, 12, 14 from `xs` to `lg`, the DOM's side padding and the text's own 4).
#[test]
fn emits_an_editors_size_and_the_runtime_draws_it() {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("kotlin-text-editor-size");
    let dir = root.join("Sources/Editors");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        r#"let package = Package(name: "Editors", platforms: [.android(26)], targets: [.module("Editors")])"#,
    )
    .unwrap();
    std::fs::write(
        dir.join("Editors.bloom"),
        r#"public struct Editors: View {
        @State var draft: String = ""
        var body: some View { VStack {
            TextEditor($draft).size(.sm)
        } }
    }"#,
    )
    .unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, issues) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(issues.is_empty(), "{issues:?}");
    let code: String = files.iter().map(|f| f.text.as_str()).collect();
    let field = code.lines().find(|s| s.contains("TextEditor(Binding")).unwrap_or_else(|| panic!("{code}"));
    assert!(field.contains("size = ControlSize.sm"), "{code}");
    let controls = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/ui/Controls.kt"),
    )
    .unwrap();
    assert!(controls.contains(
        "  size: ControlSize = ControlSize.md,\n) {\n  if (!description.isNullOrEmpty() || showCount) {"
    ));
    assert!(controls.contains(".padding(horizontal = editorInset(size), vertical = Space.sm)"));
    for (rung, inset) in [("xs", 8), ("sm", 10), ("md", 12)] {
        assert!(controls.contains(&format!("  ControlSize.{rung} -> {inset}.dp\n")), "{rung}");
    }
    assert!(controls.contains("  ControlSize.lg, ControlSize.xl -> 14.dp\n"));
}
