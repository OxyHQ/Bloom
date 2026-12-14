//! `.floatingContentAnchor()` on the Kotlin backend: a view in a list's row says it is top chrome for the list's floating view (Mention's
//! "What's new?" composer under Home's tabs, its "N new posts" pill), as the runtime's modifier (`Views.kt`'s `bloomFloatingContentAnchor`,
//! which joins the row to the screen's top chrome stack as top content; the stack's line, `chromeStackState`, hangs the pill under the lower
//! of that row and the live pinned one).

fn kotlin_of(source: &str) -> (String, Vec<String>) {
    let root = std::env::temp_dir().join(format!("bloom-native-floating-anchor-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Home");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Home\",\n  platforms: [.android(26)],\n  targets: [.module(\"Home\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Home.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.as_str()).collect(), problems.iter().map(|p| p.message.clone()).collect())
}

#[test]
fn a_row_that_is_top_chrome_is_the_runtimes_modifier() {
    let (kotlin, problems) = kotlin_of(
        "public struct Home: View {\n  let rows: [String] = [\"Tabs\", \"Composer\", \"Post\"]\n  var body: some View {\n    VirtualList(rows, { row in\n      if row.item == \"Composer\" {\n        VStack(spacing: .none) { Text(\"What's new?\") }\n          .padding(.md)\n          .floatingContentAnchor()\n      } else {\n        Text(row.item)\n      }\n    })\n    .stickyIndices([0])\n    .floatingContent(Text(\"3 new posts\"))\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(kotlin.contains(".bloomFloatingContentAnchor()"), "{kotlin}");
}
