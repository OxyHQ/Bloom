//! `GroupedSection(…).footerAction("See all") { … }` on the Kotlin and Swift backends: the card's last row, its label and its action,
//! handed to Compose's `GroupedSection` as `footerLabel` and `onFooterAction`, and to SwiftUI's as its method.

use std::path::PathBuf;

fn package(tag: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-grouped-footer-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Rows");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Rows\",\n  platforms: [.iOS(17), .android(26)],\n  targets: [.module(\"Rows\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Rows.bloom"),
        "public struct Probe: View {\n  @State private var all = false\n  var body: some View {\n    GroupedSection(GroupedSectionItem(\"Coffee\"), GroupedSectionItem(\"Rent\")).footerAction(\"See all\") { all = true }\n  }\n}\n",
    )
    .expect("source");
    root
}

#[test]
fn the_foot_row_reaches_compose_and_swiftui() {
    let root = package("both");
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (kotlin, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let kotlin: String = kotlin.iter().map(|f| f.text.as_str()).collect();
    assert!(kotlin.contains("footerLabel = \"See all\""), "{kotlin}");
    assert!(kotlin.contains("onFooterAction = {"), "{kotlin}");
    let (swift, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let swift: String = swift.iter().map(|f| f.text.as_str()).collect();
    assert!(swift.contains(".footerAction(\"See all\")"), "{swift}");
}

/// A grouped option keeps the row's own press and obtains the state that any view can expose to a screen reader.
#[test]
fn grouped_option_state_reaches_compose_and_swiftui() {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("grouped-option-state");
    let module = root.join("Sources/Rows");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(name: \"State\", platforms: [.iOS(17), .android(26)], targets: [.module(\"Rows\")])\n",
    )
    .unwrap();
    std::fs::write(
        module.join("Plan.bloom"),
        r#"public struct Plan: View {
  let chosen: Bool
  let select: () -> Void
  var body: some View {
    GroupedSection {
      GroupedSectionItem("Family").role(.radio).accessibilityState(checked: chosen).onPress { select() }
    }
  }
}
"#,
    )
    .unwrap();
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (kotlin, errors) = bloom_native::kotlin::emit_all(&app);
    assert!(errors.is_empty(), "{:?}", errors.iter().map(|p| &p.message).collect::<Vec<_>>());
    let kotlin: String = kotlin.iter().map(|f| f.text.as_str()).collect();
    assert!(kotlin.contains(".bloomAccessibilityState(checked = chosen)"), "{kotlin}");
    let (swift, errors) = bloom_native::swift::emit_all(&app);
    assert!(errors.is_empty(), "{:?}", errors.iter().map(|p| &p.message).collect::<Vec<_>>());
    let swift: String = swift.iter().map(|f| f.text.as_str()).collect();
    assert!(swift.contains(".bloomAccessibilityState(checked: chosen)"), "{swift}");
}
