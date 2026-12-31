//! A navigation landmark groups separate destinations. The current page has
//! its own state, independent from selection or expansion.
#[test]
fn navigation_landmark_and_current_destination_reach_both_backends() {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("navigation-landmark");
    let module = root.join("Sources/Pages");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(name: \"App\", platforms: [.iOS(17), .android(26)], targets: [.module(\"Pages\")])\n",
    )
    .unwrap();
    std::fs::write(
        module.join("Places.bloom"),
        r#"public struct Places: View {
  let current: Bool
  var body: some View {
    VStack {
      Text("Library").role(.button).accessibilityState(current: current)
      Text("Albums").role(.button).accessibilityState(current: !current)
    }
    .role(.navigation)
    .label("Photos")
  }
}
"#,
    )
    .unwrap();
    let app =
        bloom_native::load_modules(&root, &[], None).unwrap_or_else(|errors| panic!("{}", errors[0].message));
    let (files, errors) = bloom_native::kotlin::emit_all(&app);
    assert!(errors.is_empty(), "{:?}", errors.iter().map(|p| &p.message).collect::<Vec<_>>());
    let kotlin: String = files.iter().map(|f| f.text.as_str()).collect();
    assert!(kotlin.contains(".bloomRole(AccessibilityRole.navigation)"), "{kotlin}");
    assert!(kotlin.contains(".bloomAccessibilityState(current = current)"), "{kotlin}");
    let (files, errors) = bloom_native::swift::emit_all(&app);
    assert!(errors.is_empty(), "{:?}", errors.iter().map(|p| &p.message).collect::<Vec<_>>());
    let swift: String = files.iter().map(|f| f.text.as_str()).collect();
    assert!(swift.contains(".accessibilityElement(children: .contain)"), "{swift}");
    assert!(swift.contains(".bloomAccessibilityState(current: current)"), "{swift}");
}
