//! `.onScreenFocus { }` / `.onScreenBlur { }` on the Kotlin backend: the runtime's
//! `ScreenFocusEffect` runs the body at each focus and cancels it (its `defer`s) at each blur
//! (the runtime's side is core42's `screen-focus-kotlin-spec.md`).

#[test]
fn focus_and_blur_are_the_runtimes_focus_effect() {
    let root = std::env::temp_dir().join(format!("bloom-native-focus-{}", std::process::id()));
    let module = root.join("Sources/Feed");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Feed\",\n  platforms: [.android(26)],\n  targets: [.module(\"Feed\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("FeedScreen.bloom"),
        "public struct FeedScreen: View {\n  let onShown: () -> Void\n  let onHidden: () -> Void\n  var body: some View {\n    Text(\"Feed\")\n      .onScreenFocus {\n        onShown()\n      }\n      .onScreenBlur {\n        onHidden()\n      }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert_eq!(text.matches("ScreenFocusEffect {").count(), 2, "{text}");
    assert!(!text.contains("LaunchedEffect"), "{text}");
    assert!(text.contains("onHidden()"), "{text}");
}

/// `.onScreenFocus(initial: false) { }`: the runtime's `ScreenFocusEffect(initial = false)`, which skips the screen's first focus
/// and runs the body each time it comes into focus again (a `Task` in it reads what the screen shows again).
#[test]
fn initial_false_is_the_focus_effect_again() {
    let root = std::env::temp_dir().join(format!("bloom-native-focus-again-{}", std::process::id()));
    let module = root.join("Sources/Feed");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Feed\",\n  platforms: [.android(26)],\n  targets: [.module(\"Feed\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("FeedScreen.bloom"),
        "public struct FeedScreen: View {\n  let reload: () async -> Void\n  var body: some View {\n    Text(\"Feed\")\n      .onScreenFocus(initial: false) {\n        Task { await reload() }\n      }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert_eq!(text.matches("ScreenFocusEffect(initial = false) {").count(), 1, "{text}");
    assert!(text.contains("reload()"), "{text}");
}
