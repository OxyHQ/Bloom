//! `view.badge(Badge(…).placement(…))` on the native backends: a badge on a corner of any view (a status dot on an avatar), as the
//! DOM's `m$badge` draws it. Kotlin writes the runtime's `BloomBadged` around the view, the badge given its `placement` (its corner,
//! read by `BloomBadged` from the badge's node); Swift writes the runtime's `bloomBadge(_:)`, which reads the badge's own corner.
//! Before, Compose reported "the runtime has no `bloomBadge`" and Swift had only a toolbar's words for it.

fn package(platform: &str) -> std::path::PathBuf {
    let root =
        std::env::temp_dir().join(format!("bloom-native-badge-{}-{}", platform.len(), std::process::id()));
    let module = root.join("Sources/Card");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        format!("let package = Package(\n  name: \"Card\",\n  platforms: [{platform}],\n  targets: [.module(\"Card\")]\n)\n"),
    )
    .expect("manifest");
    std::fs::write(
        module.join("Card.bloom"),
        "public struct Card: View {\n  let name: String\n  let unread: Int\n  var body: some View {\n    VStack {\n      Avatar(name)\n        .badge(Badge().dot().tint(.success).placement(.bottomRight))\n      Icon(.bell).badge(Badge(unread).max(99))\n    }\n  }\n}\n",
    )
    .expect("source");
    root
}

#[test]
fn kotlin_draws_the_badge_on_its_corner() {
    let root = package(".android(26)");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert_eq!(text.matches("BloomBadged(").count(), 2, "{text}");
    assert!(text.contains("placement = BadgePlacement.bottomRight"), "{text}");
    assert!(!text.contains("bloomBadge("), "{text}");
}

#[test]
fn swift_draws_the_badge_on_its_corner() {
    let root = package(".iOS(17)");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert_eq!(text.matches(".bloomBadge(").count(), 2, "{text}");
    assert!(text.contains(".placement(.bottomRight)"), "{text}");
}
