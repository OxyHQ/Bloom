//! `.id(…)` on a view held as a value (Inbox's `DailyBriefCard`: `if let drawn = listRow(item) { drawn.id(item.messageId) }`, and a
//! `View` prop): Compose's `key(v) { … }` around the value, as a node's `.id` is. The backend reported it as uncovered and drew the
//! value without its identity, so `bloom check --platform android` failed and the app wrapped the value in a stack to key it (Inbox#390).
//! The golden `view_value_id` holds the same program to kotlinc (`scripts/compile-goldens.sh`).

use std::path::PathBuf;

const SOURCE: &str = r#"public struct Item {
  let id: String
}

public struct Card: View {
  let listRow: (Item) -> View?
  let items: [Item]
  let lead: View

  public var body: some View {
    VStack {
      lead.id("lead")
      for item in items {
        if let drawn = listRow(item) {
          drawn.id(item.id)
        }
      }
      lead.padding(.all, .sm).id(items.count)
    }
  }
}
"#;

fn kotlin() -> String {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-view-value-id-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/App");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"App\",\n  platforms: [.android(26)],\n  app: App(id: \"so.oxy.viewvalueid\"),\n  targets: [.app(\"App\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("App.bloom"), SOURCE).expect("source");
    let program = bloom_native::load_with_std(&root, &[]).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (emitted, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{}", problems[0].render(Some(SOURCE)));
    emitted.iter().filter(|f| f.text.contains("fun Card(")).map(|f| f.text.clone()).collect()
}

#[test]
fn a_view_values_id_is_its_key() {
    let k = kotlin();
    for keyed in ["key(\"lead\") {\n      lead()\n    }", "key(item.id) {\n            drawn()\n          }"]
    {
        assert!(k.contains(keyed), "missing {keyed:?} in:\n{k}");
    }
    // With layout modifiers too: the key is around the box that wears them.
    assert!(
        k.contains("key(items.count) {\n      androidx.compose.foundation.layout.Box(modifier = Modifier.bloomPadding("),
        "{k}"
    );
}
