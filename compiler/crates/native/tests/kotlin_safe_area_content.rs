//! `.safeAreaPadding(edge, .content)` on the Kotlin backend.

/// A view over full-bleed media (a reel's author, caption and actions, the media running under the tab bar) keeps clear of the content's
/// safe area: the device's and the screen's chrome over the content (`LocalChromeInsets`), the runtime's two-argument
/// `bloomSafeAreaPadding`. Without a source it stays the device's.
#[test]
fn the_content_safe_area_is_the_chromes_room_as_well_as_the_devices() {
    let root = std::env::temp_dir().join(format!("bloom-native-safe-content-{}", std::process::id()));
    let module = root.join("Sources/Reel");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Reel\",\n  platforms: [.android(26)],\n  targets: [.module(\"Reel\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Reel.bloom"),
        "public struct Reel: View {\n  var body: some View {\n    VStack {\n      Text(\"caption\").safeAreaPadding(.bottom, .content)\n      Text(\"controls\").safeAreaPadding(.bottom)\n    }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains(".bloomSafeAreaPadding(\"bottom\", \"content\")"), "{text}");
    assert!(text.contains(".bloomSafeAreaPadding(\"bottom\"))"), "{text}");
}

/// The runtime's content safe area reads the chrome's room, and the chrome's foot is never less than the app's toolbar under the screen (its
/// live inset, read where the room is used, so it follows the toolbar's fold and morph).
#[test]
fn the_runtime_reads_the_chrome_for_the_content_safe_area() {
    let modifiers = include_str!("../../../../runtime/android/so/oxy/bloom/ui/Modifiers.kt");
    let at = modifiers
        .find("fun Modifier.bloomSafeAreaPadding(edge: String, source: String)")
        .expect("the content form");
    let body = &modifiers[at..at + modifiers[at..].find("\n}\n").expect("its end")];
    assert!(body.contains("LocalChromeInsets.current") && body.contains("chrome.footPx(this)"), "{body}");
    let chrome = include_str!("../../../../runtime/android/so/oxy/bloom/ui/Chrome.kt");
    assert!(
        chrome.contains("maxOf(bottomToolbarRoom.intValue, outer.footPx(density)) + clearancePx"),
        "the foot keeps the tab bar's room"
    );
}
