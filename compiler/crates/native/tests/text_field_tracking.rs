//! A text field's `.tracking()` reaches its words typed and its placeholder on every native backend (a code box's wide tracking):
//! Android's field takes it as a text does (`tracking`, `trackingPoints`), iOS's reads the tracking its chain hands down. Android
//! refused it as unsupported before.
#[test]
fn a_text_field_takes_its_tracking() {
    let root = std::env::temp_dir().join(format!("bloom-text-field-tracking-{}", std::process::id()));
    let dir = root.join("Sources/Fields");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        r#"let package = Package(name: "Fields", platforms: [.android(26), .iOS(17)], targets: [.module("Fields")])"#,
    )
    .unwrap();
    std::fs::write(
        dir.join("Fields.bloom"),
        r#"public struct Fields: View {
        @State var code: String = ""
        @State var secret: String = ""
        var body: some View { VStack {
            TextField($code, "Code").font("24").font(.mono).tracking(.widest).textAlign(.center)
            SecureField($secret, "PIN").tracking(2)
        } }
    }"#,
    )
    .unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, issues) = bloom_native::kotlin::emit_all(&app);
    let (swift, diagnostics) = bloom_native::swift::emit_all(&app);
    std::fs::remove_dir_all(root).unwrap();
    assert!(issues.is_empty(), "{issues:?}");
    assert!(diagnostics.is_empty(), "{diagnostics:?}");
    let code: String = files.iter().map(|f| f.text.as_str()).collect();
    let field = code.lines().find(|l| l.contains("TextField(Binding")).unwrap_or_else(|| panic!("{code}"));
    assert!(field.contains("tracking = Tracking.widest"), "{code}");
    assert!(field.contains("font = fontOfSize(24.0).inFace(TextFace.mono)"), "{code}");
    let secure = code.lines().find(|l| l.contains("SecureField(Binding")).unwrap_or_else(|| panic!("{code}"));
    assert!(secure.contains("trackingPoints = 2.0"), "{code}");
    let swift: String = swift.iter().map(|f| f.text.as_str()).collect();
    // The field's own modifiers first (they return the field), then the text trait the field reads from its environment.
    let at = swift.find("TextField($code, \"Code\")").unwrap_or_else(|| panic!("{swift}"));
    let chain = &swift[at..];
    let (font, tracking) =
        (chain.find(".bloomFont(.mono)").unwrap(), chain.find(".bloomTracking(.widest)").unwrap());
    assert!(font < tracking, "{swift}");
}
