//! `push(route, transition:)`: a navigation's transition on the native backends. Android and iOS accept it and play their own push (the
//! web draws the sweep, `runtime/web/src/sweep.ts`), so a `.sweep(from:)` reaches the runtime's `push` as a value of its mirrored
//! `NavigationTransition`, and a bare `push(route)` stays as it was.

const SOURCE: &str = r#"public enum Route: Routable {
  case home
  case done
}

public struct Turns: View {
  var body: some View {
    VStack {
      Button("Pay") { push(Route.done, transition: .sweep(from: .bottom)) }
      Button("Ring") { replace(Route.done, transition: .sweep(from: .center)) }
      Button("Edge") { push(Route.done, transition: .sweep()) }
      Button("Plain") { push(Route.done, transition: .automatic) }
      Button("Bare") { push(Route.home) }
    }
  }
}
"#;

fn package(tag: &str) -> std::path::PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-transition-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Turns");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Turns\",\n  platforms: [.android(26), .iOS(17)],\n  targets: [.module(\"Turns\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Turns.bloom"), SOURCE).expect("source");
    root
}

#[test]
fn kotlin_passes_the_transition_to_the_runtimes_push() {
    let root = package("kotlin");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let text = files.iter().map(|f| f.text.as_str()).collect::<Vec<_>>().join("\n");
    // The runtime's mirrors (`Navigation.kt`): a static member is `Type__member`, a case is the enum's constant.
    for expected in [
        "push(Route.done, transition = NavigationTransition__sweep(from = SweepEdge.bottom))",
        "replace(Route.done, transition = NavigationTransition__sweep(from = SweepEdge.center))",
        "push(Route.done, transition = NavigationTransition__sweep())",
        "push(Route.done, transition = NavigationTransition__automatic)",
        "push(Route.home)",
    ] {
        assert!(text.contains(expected), "{expected}\n{text}");
    }
}

#[test]
fn swift_passes_the_transition_to_the_runtimes_push() {
    let root = package("swift");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let text = files.iter().map(|f| f.text.as_str()).collect::<Vec<_>>().join("\n");
    // The runtime's mirrors (`BloomUI/Nodes/Navigation.swift`) take the call as it is written.
    for expected in [
        "push(Route.done, transition: .sweep(from: .bottom))",
        "replace(Route.done, transition: .sweep(from: .center))",
        "push(Route.done, transition: .sweep())",
        "push(Route.done, transition: .automatic)",
        "push(Route.home)",
    ] {
        assert!(text.contains(expected), "{expected}\n{text}");
    }
}
