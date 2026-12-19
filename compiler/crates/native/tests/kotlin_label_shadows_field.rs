//! A parameter whose label names a field of its class (`func change(_ id: String, saving add: Bool)` beside `var saving: Set<String>`):
//! Kotlin's parameter takes the label, so inside the method the field is `this.saving`, in a read, in a mutating member's copy
//! (`saving.insert(id)`) and in the write back, never the `Bool` parameter (Homiio's `SavedStore`, which kotlinc refused).

use std::path::PathBuf;

const SOURCE: &str = r#"@Observable
@MainActor
public final class Store {
  public private(set) var saving: Set<String> = []
  public private(set) var order: [String] = []

  public init(saving first: String) {
    saving.insert(first)
  }

  public func mark(_ id: String, saving add: Bool) {
    if add { saving.insert(id) } else { saving.remove(id) }
  }

  public func change(_ id: String, saving add: Bool, order first: Bool) async -> Bool {
    if add { saving.insert(id) } else { saving.remove(id) }
    if first { order.append(id) }
    await Task.yield()
    saving.remove(id)
    return saving.isEmpty
  }
}
"#;

/// The store's Kotlin, emitted once for every test (one package directory, never removed under another test).
fn kotlin() -> &'static str {
    static KOTLIN: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    KOTLIN.get_or_init(emit)
}

fn emit() -> String {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-label-shadow-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/App");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"App\",\n  platforms: [.android(26)],\n  app: App(id: \"so.oxy.labelshadow\"),\n  targets: [.app(\"App\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("App.bloom"), SOURCE).expect("source");
    let program = bloom_native::load_with_std(&root, &[]).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (emitted, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{}", problems[0].render(None));
    emitted.iter().find(|f| f.text.contains("class Store")).expect("the store").text.clone()
}

/// The body of the member that starts with `head`, to the end of its block.
fn member<'a>(kt: &'a str, head: &str) -> &'a str {
    let body = &kt[kt.find(head).unwrap_or_else(|| panic!("no `{head}` in\n{kt}"))..];
    &body[..body.find("\n  }").unwrap_or(body.len())]
}

/// Every line of `body` reads and writes `field` as `this.field`, never the bare name the parameter took.
fn field_through_this(body: &str, field: &str) {
    for line in body.lines() {
        let code = line.trim();
        for bare in
            [format!(" {field}."), format!("= {field}."), format!("{{ {field}."), format!("({field}.")]
        {
            assert!(!code.contains(&bare), "the `{field}` parameter read as the field: {code}\n{body}");
        }
        assert!(
            !code.starts_with(&format!("{field} = ")) && !code.contains(&format!("; {field} = ")),
            "the `{field}` parameter written as the field: {code}\n{body}"
        );
    }
    assert!(body.contains(&format!("this.{field}")), "{body}");
}

#[test]
fn a_method_whose_label_names_a_field_reaches_the_field() {
    let kt = kotlin();
    field_through_this(member(kt, "fun mark("), "saving");
}

#[test]
fn a_main_actor_async_method_whose_label_names_a_field_reaches_the_field() {
    let kt = kotlin();
    let body = member(kt, "fun change(");
    assert!(body.contains("mainIsolated"), "an isolated method:\n{body}");
    field_through_this(body, "saving");
    field_through_this(body, "order");
}

#[test]
fn an_init_whose_label_names_a_field_reaches_the_field() {
    let kt = kotlin();
    field_through_this(member(kt, "init {"), "saving");
}
