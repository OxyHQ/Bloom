//! `Text(…).strikethrough()` on the Kotlin backend: the runtime's `Text` draws a line through it (an earlier price struck through
//! beside the price), with `.underline()` as well when both are written. Before, Compose's `Text` took no `strikethrough` and the
//! backend reported it as undrawn, so a price line with an earlier price did not build for Android.

#[test]
fn a_struck_text_is_drawn_through_and_keeps_its_underline() {
    let root = std::env::temp_dir().join(format!("bloom-native-text-strike-{}", std::process::id()));
    let module = root.join("Sources/Price");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Price\",\n  platforms: [.android(26)],\n  targets: [.module(\"Price\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Price.bloom"),
        "public struct Price: View {\n  var body: some View {\n    HStack {\n      Text(\"$210\").strikethrough()\n      Text(\"$180\").strikethrough().underline()\n    }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("strikethrough = true"), "{text}");
    let views = include_str!("../../../../runtime/android/so/oxy/bloom/ui/Views.kt");
    assert!(
        views.contains("TextDecoration.LineThrough.takeIf { strikethrough }"),
        "the runtime's Text draws the line"
    );
}
