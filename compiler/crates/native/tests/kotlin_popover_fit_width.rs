//! `.popover($open, Popover(…).frame(width: .fit))` on the Kotlin backend: a panel as wide as its content (`fitWidth = true`), not the
//! view's width, nor `bloomPopoverDp(Length.fit)`, which no overload takes and kotlinc rejected (BloomUI's search bar, whose panel
//! hangs under one of its segments).

#[test]
fn a_fit_popover_is_as_wide_as_its_content() {
    let root = std::env::temp_dir().join(format!("bloom-native-popover-fit-{}", std::process::id()));
    let module = root.join("Sources/Drop");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Drop\",\n  platforms: [.android(26)],\n  targets: [.module(\"Drop\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Drop.bloom"),
        "public struct Drop: View {\n  @State private var open = false\n  @State private var other = false\n  var body: some View {\n    VStack {\n      Text(\"bar\").popover($open, Popover(Text(\"panel\")).side(.bottom, .end).frame(width: .fit))\n      Text(\"field\").popover($other, Popover(Text(\"list\")).frame(width: \"280\"))\n    }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("fitWidth = true"), "{text}");
    assert!(!text.contains("Length.fit"), "{text}");
    assert!(text.contains("width = bloomPopoverDp(280.0)"), "a width of its own stays: {text}");
}
