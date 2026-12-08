//! A top toolbar's item that an `if` brings and takes (`.toolbar { if signedIn { … } }`) appears and leaves with a motion on Kotlin
//! (`ToolbarItemPresence`), as the DOM's toolbar plays it; an `if let`, an `if` with an `else` and an `if` inside another view are drawn as they are.

#[test]
fn an_item_an_if_brings_into_a_toolbar_appears_and_leaves() {
    let root = std::env::temp_dir().join(format!("bloom-native-toolbar-presence-{}", std::process::id()));
    let module = root.join("Sources/Items");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Items\",\n  platforms: [.android(26)],\n  targets: [.module(\"Items\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Items.bloom"),
        "public struct Profile: View {\n\
         \x20 let own: Bool\n\
         \x20 let handle: String?\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Posts\")\n\
         \x20     .title(\"Profile\")\n\
         \x20     .toolbar {\n\
         \x20       if !own {\n\
         \x20         Button(\"Message\") {}\n\
         \x20       }\n\
         \x20       if let h = handle {\n\
         \x20         Button(h) {}\n\
         \x20       }\n\
         \x20       if own {\n\
         \x20         Button(\"Edit\") {}\n\
         \x20       } else {\n\
         \x20         Button(\"Follow\") {}\n\
         \x20       }\n\
         \x20       Button(\"More\") {}\n\
         \x20     }\n\
         \x20 }\n\
         }\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("so.oxy.bloom.ui.ToolbarItemPresence(visible = !own) {"), "{text}");
    assert_eq!(text.matches("ToolbarItemPresence(").count(), 1, "{text}");
}

/// The runtime's presence: the old kit's ScaleAndFadeIn and ScaleAndFadeOut (0.7 and transparent, 300 ms on `withTiming`'s curve), a leaving
/// item a picture of its last frame, and nothing played on the first composition.
#[test]
fn the_runtime_plays_the_kits_scale_and_fade() {
    let c = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/ui/Chrome.kt"),
    )
    .unwrap();
    assert!(c.contains("fun ToolbarItemPresence(visible: Boolean, content: @Composable () -> Unit) {"));
    assert!(c.contains(
        "val progress = remember { androidx.compose.animation.core.Animatable(if (visible) 1f else 0f) }"
    ));
    assert!(c.contains("scaleX = 0.7f + 0.3f * p"));
    assert!(c.contains(
        "tween<Float>(300, easing = androidx.compose.animation.core.CubicBezierEasing(0.455f, 0.03f, 0.515f, 0.955f))"
    ));
    assert!(c.contains(".drawBehind { drawLayer(picture) }"));
}
