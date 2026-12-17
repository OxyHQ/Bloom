//! `.font`, `.weight`, `.leading` and `.tracking` on a view that draws no text of its own (a stack, a view of the app) are handed
//! to the texts inside it on Compose (`BloomTextTraits`), as the DOM's inherited font: they were reported (`the runtime's VStack
//! takes no font`) and Android drew every such text at the body's size while the web drew it at the stack's. A text's own trait is
//! still its argument.

fn kotlin(name: &str, source: &str) -> String {
    let root = std::env::temp_dir().join(format!("bloom-native-text-traits-{name}-{}", std::process::id()));
    let module = root.join("Sources/Traits");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        r#"let package = Package(name: "Traits", platforms: [.android(26)], targets: [.module("Traits")])"#,
    )
    .unwrap();
    std::fs::write(module.join("Traits.bloom"), source).unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    std::fs::remove_dir_all(&root).unwrap();
    assert!(
        problems.is_empty(),
        "{}",
        problems.iter().map(|p| p.message.clone()).collect::<Vec<_>>().join("\n")
    );
    files.iter().map(|file| file.text.as_str()).collect()
}

#[test]
fn a_stacks_text_traits_are_handed_to_the_texts_inside_it() {
    let code = kotlin(
        "stack",
        r#"public struct Traits: View {
      let spread: Double
      var body: some View {
        ZStack {
          VStack {
            Text("Inherits")
            Text("Own").font(.caption1).weight(.bold)
          }
          .font(.title1)
          .weight(.semibold)
          .leading(.tight)
          .tracking(.wide)
          HStack { Text("Points") }.tracking(spread)
        }
      }
    }"#,
    );
    let traits =
        code.split("BloomTextTraits(").nth(1).and_then(|r| r.split(')').next()).expect("the stack's traits");
    for part in ["font = ", "weight = ", "leading = ", "tracking = "] {
        assert!(traits.contains(part), "{part}: {traits}\n{code}");
    }
    // The stack itself takes none of them, and a text keeps its own.
    assert!(!code.contains("VStack(font"), "{code}");
    let own = code.split("Text(\"Own\"").nth(1).and_then(|r| r.split('\n').next()).expect("the text's own");
    assert!(own.contains("font = ") && own.contains("weight = "), "{own}");
    // A tracking in points is the runtime's `trackingPoints`.
    assert!(code.contains("BloomTextTraits(trackingPoints = spread)"), "{code}");
}

#[test]
fn a_view_of_the_apps_text_traits_are_handed_to_its_texts() {
    let code = kotlin(
        "app-view",
        r#"struct Caption: View {
      var body: some View { Text("Under") }
    }
    public struct Traits: View {
      var body: some View { Caption().font(.caption1).weight(.medium) }
    }"#,
    );
    assert!(code.contains("BloomTextTraits(font = "), "{code}");
}
