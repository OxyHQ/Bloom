//! `.rootToolbarTrailing { view }` on the native backends: what ends every screen's top toolbar within, after its own actions (Gemies' notification
//! bell). Compose provides `LocalRootToolbarTrailing` around the view (`Chrome.kt` draws it after the toolbar's items, none in a sheet or a dialog);
//! SwiftUI accepts it and draws it not yet, as `.rootToolbarLeading`.

const SOURCE: &str = "public struct Shell: View {\n  let bell: Bool\n  public var body: some View {\n    VStack {\n      Text(\"main\")\n      VStack { Text(\"player\") }.rootToolbarTrailing(none)\n    }\n    .rootToolbarTrailing(bell ? { Text(\"bell\") } : none)\n  }\n}\n";

fn package(platform: &str) -> std::path::PathBuf {
    let root = std::env::temp_dir().join(format!(
        "bloom-native-root-trailing-{}-{}",
        platform.len(),
        std::process::id()
    ));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Shell");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        format!("let package = Package(\n  name: \"Shell\",\n  platforms: [{platform}],\n  targets: [.module(\"Shell\")]\n)\n"),
    )
    .expect("manifest");
    std::fs::write(module.join("Shell.bloom"), SOURCE).expect("source");
    root
}

fn runtime(path: &str) -> String {
    std::fs::read_to_string(format!("{}/../../../runtime/{path}", env!("CARGO_MANIFEST_DIR"))).expect(path)
}

#[test]
fn compose_provides_the_trailing_control_and_the_toolbar_draws_it_last() {
    let root = package(".android(26)");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("LocalRootToolbarTrailing provides (if (bell) ({"), "{text}");
    assert!(text.contains("LocalRootToolbarTrailing provides null"), "{text}");
    let chrome = runtime("android/so/oxy/bloom/ui/Chrome.kt");
    assert!(chrome.contains(
        "val LocalRootToolbarTrailing = staticCompositionLocalOf<(@Composable () -> Unit)?> { null }"
    ));
    // Every screen's toolbar but a sheet's or a dialog's, after the screen's own items.
    assert!(
        chrome.contains(
            "val rootTrailing = if (sheetClose == null) LocalRootToolbarTrailing.current else null"
        )
    );
    let sheets = runtime("android/so/oxy/bloom/ui/Sheets.kt");
    assert_eq!(sheets.matches("LocalRootToolbarTrailing provides null").count(), 2);
}

#[test]
fn swiftui_accepts_it() {
    let root = package(".iOS(17)");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains(".bloomRootToolbarTrailing("), "{text}");
    let modifiers = runtime("ios/Sources/BloomUI/Modifiers.swift");
    assert!(modifiers.contains("public func bloomRootToolbarTrailing(_ none: Never?) -> some View"));
}
