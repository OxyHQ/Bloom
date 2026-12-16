//! `.blur(radius)` beside `.corner(…)` on the Kotlin backend: a Gaussian blur of the view's own pixels (`bloomBlur(radius)`), which no
//! corner reshapes, while the island `.blur()` is a material that takes the corner as its shape. The corner was merged into both, and
//! `bloomBlur(0.5, corner = Corner.full)` did not compile ("Argument already passed for this parameter"): BloomUI's agent editor's
//! glossy swatches.

#[test]
fn a_radius_blur_keeps_its_radius_and_the_island_takes_the_corner() {
    let root = std::env::temp_dir().join(format!("bloom-native-blur-radius-corner-{}", std::process::id()));
    let module = root.join("Sources/Gloss");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Gloss\",\n  platforms: [.android(26)],\n  targets: [.module(\"Gloss\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Gloss.bloom"),
        "public struct Gloss: View {\n  var body: some View {\n    VStack {\n      Text(\"soft\").corner(.full).blur(0.5)\n      Text(\"island\").blur().corner(.lg)\n    }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains(".bloomBlur(0.5)"), "{text}");
    assert!(!text.contains(".bloomBlur(0.5, corner"), "{text}");
    assert!(text.contains(".bloomBlur(corner = "), "the island takes its corner: {text}");
}
