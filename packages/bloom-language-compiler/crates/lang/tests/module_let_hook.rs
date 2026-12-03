//! A hook bound at module scope (`private let useTextStyles = createTokenStyles { t in … }`) and
//! called in a view ran on the first render only: the memo cached it behind its sentinel, so the
//! colours kept the first theme, and a stateful hook would break React's hook order (Mention's
//! VideoFeedTabs and BaseWidget, reported 12-02). A module constant named `use[A-Z]…` is a hook,
//! as a module function of that name is. (Its own file: appends to one shared test file made PRs
//! conflict.)

use bloom_lang::{Options, compile};

fn compiled(source: &str) -> (Vec<String>, String) {
    let out = compile(source, "a.bloom", &Options::default());
    (out.diagnostics.iter().map(|d| d.rendered.clone()).collect(), out.code)
}

const HOOK: &str = r#"func makeCounter() -> () -> Int { { 1 } }

private let useCount = makeCounter()
"#;

#[test]
fn a_module_constant_named_like_a_hook_runs_every_render() {
    let (found, code) = compiled(&format!(
        "{HOOK}
public struct P: View {{
  let label: String
  let count = useCount()

  var body: some View {{
    Text(\"\\(label) \\(count)\")
  }}
}}
"
    ));
    assert!(found.is_empty(), "{found:?}");
    assert!(code.contains("const count = useCount();"), "{code}");
    assert!(!code.contains("count = useCount();\n$[0] = count;"), "{code}");
    // Its value is a dependency of what draws it.
    assert!(code.contains("$[1] !== count"), "{code}");
}

#[test]
fn a_module_constant_hook_is_called_where_hooks_are() {
    let (found, _) = compiled(&format!(
        "{HOOK}
public struct P: View {{
  var body: some View {{
    Button(Text(\"x\")).onPress {{ _ = useCount() }}
  }}
}}
"
    ));
    assert!(found.iter().any(|d| d.contains("B0420") && d.contains("`useCount`")), "{found:?}");
}

#[test]
fn a_module_constant_of_another_name_is_a_plain_call() {
    let (found, code) = compiled(
        "func makeCounter() -> () -> Int { { 1 } }

private let counter = makeCounter()

public struct P: View {
  var body: some View {
    Button(Text(\"x\")).onPress { _ = counter() }
  }
}
",
    );
    assert!(found.is_empty(), "{found:?}");
    assert!(code.contains("counter()"), "{code}");
}
