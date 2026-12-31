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

#[test]
fn pinch_began_shares_one_native_recognizer_even_when_declared_after_change() {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("pinch-began-native");
    let module = root.join("Sources/Live");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        r#"let package = Package(name: "Live", platforms: [.iOS(17), .android(26)], targets: [.module("Live")])"#,
    )
    .expect("manifest");
    std::fs::write(
        module.join("Live.bloom"),
        r#"public struct Live: View {
  let click: (Double, Double) -> Void
  var body: some View {
    VStack {
      Text("photo")
        .pinch { p in click(p.scale, p.rotation) }
        .onPinchBegan { point in click(point.x, point.y) }
        .onPinchEnded { end in click(end.velocity, end.rotation) }
      Text("map").onPinchBegan { origin in click(origin.x, origin.y) }
    }
  }
}
"#,
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (kotlin, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{problems:?}");
    let (swift, problems) = bloom_native::swift::emit_all(&app);
    assert!(problems.is_empty(), "{problems:?}");
    let kt: String = kotlin.into_iter().map(|f| f.text).collect();
    let ios: String = swift.into_iter().map(|f| f.text).collect();
    assert_eq!(kt.matches(".bloomPinch(").count(), 2, "{kt}");
    assert_eq!(kt.matches("onBegan = ").count(), 2, "{kt}");
    assert!(kt.contains("point.first") && kt.contains("point.second"), "{kt}");
    assert!(kt.contains("p.third") && kt.contains("end.second"), "{kt}");
    assert_eq!(ios.matches(".bloomOnPinchBegan(").count(), 2, "{ios}");
    assert!(!ios.contains(".bloomPinch(") && !ios.contains(".bloomOnPinchEnded("), "{ios}");
    assert!(ios.contains("point.x") && ios.contains("point.y"), "{ios}");
    assert!(ios.contains("onChange: ") && ios.contains("onEnded: "), "{ios}");
}

#[test]
fn swift_pairs_single_and_double_taps_with_or_without_a_point_in_either_order() {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("swift-double-tap");
    let module = root.join("Sources/Live");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        r#"let package = Package(name: "Live", platforms: [.iOS(17)], targets: [.module("Live")])"#,
    )
    .expect("manifest");
    std::fs::write(
        module.join("Live.bloom"),
        r#"public struct Live: View {
  let zoom: (Double, Double) -> Void
  let refresh: () -> Void
  let open: () -> Void
  var body: some View {
    VStack {
      HStack { Text("map") }.onDoubleTap { point in zoom(point.x, point.y) }
      HStack { Text("reverse") }.onDoubleTap { refresh() }.onPress { open() }
      HStack { Text("photo") }
        .onPress { open() }
        .label("Photo")
        .onDoubleTap { p in zoom(p.x, p.y) }
      HStack { Text("feed") }
        .onPress { open() }
        .label("Feed")
        .onDoubleTap { refresh() }
    }
  }
}
"#,
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    assert!(problems.is_empty(), "{problems:?}");
    let ios: String = files.into_iter().map(|f| f.text).collect();
    let lines: Vec<_> = ios.lines().map(str::trim).collect();
    assert!(ios.contains(".bloomOnDoubleTap { point in zoom(point.x, point.y) }"), "{ios}");
    let reverse = [".bloomOnDoubleTap { refresh() }", ".bloomOnPress { open() }"];
    assert!(lines.windows(2).any(|pair| pair == reverse), "{ios}");
    for double in [".bloomOnDoubleTap { p in zoom(p.x, p.y) }", ".bloomOnDoubleTap { refresh() }"] {
        assert!(lines.windows(2).any(|pair| pair == [".bloomOnPress { open() }", double]), "{ios}");
    }
}
