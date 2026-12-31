//! A ScrollArea that follows its end on the native backends (a command's output): `.defaultScrollAnchor(.bottom)`, `.onAwayFromBottom` and
//! `.scrollToEnd($jump)` are the runtime's `ScrollArea`'s own on Kotlin (`Views.kt`'s `FollowEnd`) and on Swift (`Lists.swift`'s, SwiftUI's
//! `defaultScrollAnchor` and a `ScrollViewReader`). Before, only a `VirtualList` took an anchor at its end.

fn package(platform: &str) -> std::path::PathBuf {
    let root =
        std::env::temp_dir().join(format!("bloom-native-follow-{}-{}", platform.len(), std::process::id()));
    let module = root.join("Sources/Out");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        format!("let package = Package(\n  name: \"Out\",\n  platforms: [{platform}],\n  targets: [.module(\"Out\")]\n)\n"),
    )
    .expect("manifest");
    std::fs::write(
        module.join("Out.bloom"),
        "let OUTPUT_HEIGHT = 240.0\n\npublic struct Out: View {\n  let text: String\n  @State var away = false\n  @State var jump = false\n  var body: some View {\n    VStack {\n      ScrollArea { Text(text) }.axis(.horizontal).scrollButtons()\n      ScrollArea { Text(text) }\n        .frame(maxHeight: OUTPUT_HEIGHT)\n        .defaultScrollAnchor(.bottom)\n        .onAwayFromBottom { now in away = now }\n        .scrollToEnd($jump)\n      if away { Button(\"Jump to latest\").onPress { jump = true } }\n    }\n  }\n}\n",
    )
    .expect("source");
    root
}

#[test]
fn kotlin_follows_the_end_with_the_runtimes_scroll_area() {
    let root = package(".android(26)");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(!text.contains("scrollButtons"), "{text}");
    assert!(text.contains("defaultScrollAnchor = ScrollAnchor.bottom"), "{text}");
    assert!(text.contains("onAwayFromBottom = "), "{text}");
    assert!(text.contains("scrollToEnd = "), "{text}");
}

#[test]
fn swift_follows_the_end_with_the_runtimes_scroll_area() {
    let root = package(".iOS(17)");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(!text.contains("scrollButtons"), "{text}");
    assert!(text.contains(".defaultScrollAnchor(.bottom)"), "{text}");
    assert!(text.contains(".onAwayFromBottom"), "{text}");
    assert!(text.contains(".scrollToEnd($jump)"), "{text}");
}
