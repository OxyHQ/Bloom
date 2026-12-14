//! A shared screen can ask for the available room in a web panel without adding a native toolbar.

#[test]
fn a_panel_request_preserves_the_native_screen() {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("expanded-panel");
    let module = root.join("Sources/Catalog");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(name: \"Catalog\", platforms: [.iOS(17), .android(26)], targets: [.module(\"Catalog\")])\n",
    )
    .unwrap();
    let source = r#"public struct Catalog: View {
  public var body: some View {
    Text("Catalog").expandedPanel(.main)
  }
}

public struct Detail: View {
  public var body: some View {
    Text("Details").title("Details").expandedPanel(.detail)
  }
}
"#;
    let load = |source: &str| {
        std::fs::write(module.join("Catalog.bloom"), source).unwrap();
        bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message))
    };
    let app = load(source);
    let (kotlin, issues) = bloom_native::kotlin::emit_all(&app);
    assert!(issues.is_empty(), "{:?}", issues.iter().map(|i| &i.message).collect::<Vec<_>>());
    let (swift, issues) = bloom_native::swift::emit_all(&app);
    assert!(issues.is_empty(), "{:?}", issues.iter().map(|i| &i.message).collect::<Vec<_>>());
    let swift = swift.into_iter().map(|f| f.text).collect::<String>();
    assert!(swift.contains(".bloomExpandedPanel(.main)"), "{swift}");
    assert!(swift.contains(".bloomExpandedPanel(.detail)"), "{swift}");
    let plain = load(&source.replace(".expandedPanel(.main)", "").replace(".expandedPanel(.detail)", ""));
    let (expected, issues) = bloom_native::kotlin::emit_all(&plain);
    assert!(issues.is_empty());
    assert_eq!(
        kotlin.into_iter().map(|f| f.text).collect::<String>(),
        expected.into_iter().map(|f| f.text).collect::<String>()
    );
    let _ = std::fs::remove_dir_all(root);
}
