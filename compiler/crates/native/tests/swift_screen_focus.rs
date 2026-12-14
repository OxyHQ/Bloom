//! `.onScreenFocus(initial: false) { }` on the Swift backend: the runtime's `onScreenFocus(initial:)` modifier, which runs the
//! body each time the screen is in front again (it appears again, or the scene is active again while it is shown) and never at
//! its first appearance; an `.onScreenFocus { }` with no argument stays the runtime's plain one.

#[test]
fn initial_false_is_the_runtimes_focus_again() {
    let root = std::env::temp_dir().join(format!("bloom-swift-focus-again-{}", std::process::id()));
    let module = root.join("Sources/Feed");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Feed\",\n  platforms: [.iOS(17)],\n  targets: [.module(\"Feed\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("FeedScreen.bloom"),
        "public struct FeedScreen: View {\n  let reload: () async -> Void\n  let shown: () -> Void\n  var body: some View {\n    Text(\"Feed\")\n      .onScreenFocus(initial: false) {\n        Task { await reload() }\n      }\n      .onScreenFocus {\n        shown()\n      }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    // The runtime's `onScreenFocus(initial:_:)` (`ScreenModifiers.swift`), beside the plain one (`onAppear`).
    assert_eq!(text.matches(".onScreenFocus(initial: false) {").count(), 1, "{text}");
    assert!(text.contains("Task { await reload() }"), "{text}");
    assert_eq!(text.matches(".onScreenFocus {").count(), 1, "{text}");
}
