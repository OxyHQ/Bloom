//! A view's `.corner`s set side by side on the Kotlin backend (`merge_corners`): the corners start square as a `Dp` written out, never
//! `0.dp`, which an app's file has no import for ("Unresolved reference 'dp'", BloomUI's range calendar, whose day band rounds only its
//! leading or trailing end).

#[test]
fn side_corners_start_square_without_the_dp_extension() {
    let root = std::env::temp_dir().join(format!("bloom-native-corner-sides-{}", std::process::id()));
    let module = root.join("Sources/Band");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Band\",\n  platforms: [.android(26)],\n  targets: [.module(\"Band\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Band.bloom"),
        "public struct Band: View {\n  var start: Bool\n  var end: Bool\n  var body: some View {\n    Text(\"5\")\n      .corner(start ? .sm : .none, .leading)\n      .corner(end ? .sm : .none, .trailing)\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("CornerRadii(androidx.compose.ui.unit.Dp(0f)).with("), "{text}");
    assert!(!text.contains("0.dp"), "{text}");
}
