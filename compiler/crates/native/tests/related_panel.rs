//! A shared stack declares its related cases once for each native backend.
#[test]
fn related_cases_reach_the_native_stack_as_route_values() {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("related-panel");
    let module = root.join("Sources/Reader");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(name: \"Reader\", platforms: [.iOS(17), .android(26)], targets: [.module(\"Reader\")])\n",
    )
    .unwrap();
    std::fs::write(
        module.join("Reader.bloom"),
        r#"public enum Route: Routable {
  case home
  case people(id: String)
}

public struct Reader: View {
  public var body: some View {
    NavigationStack(root: Route.home, related: [Route.people(id: "")]) { route in
      Text("Page")
    }
  }
}
"#,
    )
    .unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (kotlin, issues) = bloom_native::kotlin::emit_all(&app);
    assert!(issues.is_empty(), "{:?}", issues.iter().map(|i| &i.message).collect::<Vec<_>>());
    let kotlin = kotlin.into_iter().map(|f| f.text).collect::<String>();
    assert!(kotlin.contains("related = listOf(Route.People(id = \"\"))"), "{kotlin}");
    let (swift, issues) = bloom_native::swift::emit_all(&app);
    assert!(issues.is_empty(), "{:?}", issues.iter().map(|i| &i.message).collect::<Vec<_>>());
    let swift = swift.into_iter().map(|f| f.text).collect::<String>();
    assert!(swift.contains("related: [Route.people(id: \"\")]"), "{swift}");
    let _ = std::fs::remove_dir_all(root);
}

/// `beside:` cases reach both native stacks as route values, beside `related:`: Compose draws them as the trailing companion where both
/// fit and pushed where they do not (`Navigation.kt`), SwiftUI pushes them.
#[test]
fn beside_cases_reach_the_native_stack_as_route_values() {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("beside-panel");
    let module = root.join("Sources/Editor");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(name: \"Editor\", platforms: [.iOS(17), .android(26)], targets: [.module(\"Editor\")])\n",
    )
    .unwrap();
    std::fs::write(
        module.join("Editor.bloom"),
        r#"public enum Route: Routable {
  case home
  case gemieEdit(handle: String)
}

public struct Editor: View {
  public var body: some View {
    NavigationStack(root: Route.home, beside: [Route.gemieEdit(handle: "")]) { route in
      Text("Page")
    }
  }
}
"#,
    )
    .unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (kotlin, issues) = bloom_native::kotlin::emit_all(&app);
    assert!(issues.is_empty(), "{:?}", issues.iter().map(|i| &i.message).collect::<Vec<_>>());
    let kotlin = kotlin.into_iter().map(|f| f.text).collect::<String>();
    assert!(kotlin.contains("beside = listOf(Route.GemieEdit(handle = \"\"))"), "{kotlin}");
    let (swift, issues) = bloom_native::swift::emit_all(&app);
    assert!(issues.is_empty(), "{:?}", issues.iter().map(|i| &i.message).collect::<Vec<_>>());
    let swift = swift.into_iter().map(|f| f.text).collect::<String>();
    assert!(swift.contains("beside: [Route.gemieEdit(handle: \"\")]"), "{swift}");
    let _ = std::fs::remove_dir_all(root);
}
