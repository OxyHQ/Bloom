//! `.onTap { point in … }` on the native backends: a single tap given where it went down, from the view's top left corner. Kotlin
//! writes the runtime's `bloomOnTap` (`Modifiers.kt`, Compose's `detectTapGestures(onTap)`) and Swift the runtime's `bloomOnTap`
//! (`GestureModifiers.swift`, `onTapGesture(coordinateSpace: .local)`); each closure reads the point's `x` and `y` as written. Before,
//! only `.onDoubleTap` gave a point, and a live screenshot whose taps are clicks at the same point (Gemies' agent browser) had none.

fn package(platform: &str) -> std::path::PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-on-tap-{platform}-{}", std::process::id()));
    let module = root.join("Sources/Live");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        format!("let package = Package(\n  name: \"Live\",\n  platforms: [{platform}],\n  targets: [.module(\"Live\")]\n)\n"),
    )
    .expect("manifest");
    std::fs::write(
        module.join("Live.bloom"),
        "public struct Live: View {\n  let click: (Double, Double) -> Void\n  var body: some View {\n    Text(\"page\")\n      .onTap { point in click(point.x, point.y) }\n  }\n}\n",
    )
    .expect("source");
    root
}

#[test]
fn kotlin_writes_the_runtimes_tap_with_its_point() {
    let root = package(".android(26)");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    let line = text.lines().find(|l| l.contains(".bloomOnTap(")).unwrap_or_else(|| panic!("{text}"));
    assert!(line.contains("point"), "{line}");
}

#[test]
fn swift_writes_the_runtimes_tap_with_its_point() {
    let root = package(".iOS(17)");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains(".bloomOnTap"), "{text}");
    assert!(text.contains("point.x") && text.contains("point.y"), "{text}");
}
