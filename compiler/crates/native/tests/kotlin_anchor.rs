//! `.anchor(…)` on the Kotlin backend: the point a view's scale is about, as its turn already was. Gemies' bubble arrival grows from the
//! bubble's corner: `.scale(…).anchor(.bottomTrailing)` is `bloomScale(…, Anchor.bottomTrailing)`, and under a timing the motion's layer
//! takes it as its `origin` (`bloomMotion`, `AnimationModifiers.kt`). With nothing to scale or turn it draws nothing, as on the web.

#[test]
fn a_scale_and_a_motion_are_about_the_anchor() {
    let root = std::env::temp_dir().join(format!("bloom-native-anchor-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Bubbles");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bubbles\",\n  platforms: [.android(26)],\n  targets: [.module(\"Bubbles\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Bubbles.bloom"),
        "public struct Bubbles: View {\n  @State private var shown = false\n  var body: some View {\n    VStack {\n      VStack { Text(\"a\") }.scale(.swell).anchor(.bottomTrailing)\n      VStack { Text(\"b\") }.scale(shown ? .full : .dip).anchor(.bottomLeading).animation(.fade, shown)\n      VStack { Text(\"c\") }.scale(.focused)\n      VStack { Text(\"d\") }.rotation(.quarter).anchor(.top)\n    }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let kotlin: String = files.iter().map(|f| f.text.as_str()).collect();
    let scales: Vec<&str> = kotlin.lines().filter(|l| l.contains(".bloomScale(")).collect();
    assert!(scales.iter().any(|l| l.contains(", Anchor.bottomTrailing)")), "{scales:?}");
    assert!(kotlin.contains("origin = Anchor.bottomLeading"), "{kotlin}");
    // No anchor: about the centre, as before.
    assert!(scales.iter().any(|l| !l.contains("Anchor.")), "{scales:?}");
    assert!(kotlin.contains("Anchor.top)"), "{kotlin}");
}
