//! A member chain narrowed present (`if a?.id != none { … a?.id == b … }`), compared on either side with `==` and `!=` and
//! through two optional links, on the Kotlin backend: Kotlin compares the optional chain itself (`a?.id == b`), with no `!`
//! left closing it (the DOM's TS writes one and its eraser drops it, `dom_narrowed_chain.rs`).

#[test]
fn a_narrowed_chain_compared_either_way_is_kotlin() {
    let root = std::env::temp_dir().join(format!("bloom-native-narrowed-chain-{}", std::process::id()));
    let module = root.join("Sources/Shell");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Shell\",\n  platforms: [.android(26)],\n  targets: [.module(\"Shell\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Home.bloom"),
        r#"struct Item: Equatable {
  let id: String?
  let next: Next?
}

struct Next: Equatable {
  let code: String?
}

public struct Home: View {
  @State private var a: Item? = none
  @State private var b = "x"

  var body: some View {
    VStack {
      if a?.id != none {
        if a?.id == b { Text("eq") }
        if a?.id != b { Text("ne") }
        if b == a?.id { Text("eq, the other side") }
        if b != a?.id { Text("ne, the other side") }
      }
      if a?.next?.code != none, a?.next?.code == b { Text("two links") }
    }
  }
}
"#,
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().filter(|f| f.text.contains("fun Home")).map(|f| f.text.clone()).collect();
    assert!(!text.is_empty(), "no Home in {:?}", files.iter().map(|f| &f.path).collect::<Vec<_>>());
    for written in ["(a?.id == b)", "(a?.id != b)", "(b == a?.id)", "(b != a?.id)", "(a?.next?.code == b)"] {
        assert!(text.contains(written), "{written} in {text}");
    }
    for line in text.lines().filter(|l| l.contains("?.id") || l.contains("?.code")) {
        // A `!` closing the chain (`a?.id! ==`) is no Kotlin; `!!` and `!=` are.
        let rest = line.replace("!!", "").replace("!=", "");
        assert!(!rest.contains("id!") && !rest.contains("code!"), "{line}\n{text}");
    }
}
