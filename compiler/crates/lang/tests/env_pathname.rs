//! `@Environment(\.pathname)`: the path of the route on screen as a `String`, the language
//! router's `usePathname()` (expo-router's, a deck panel's own on the web).

use bloom_lang::{Options, compile};

fn rendered(output: &bloom_lang::Output) -> String {
    output.diagnostics.iter().map(|d| d.rendered.as_str()).collect::<Vec<_>>().join("\n")
}

#[test]
fn the_pathname_is_a_string_not_any_value() {
    let source = "public struct Crumb: View {
  @Environment(\\.pathname) private var pathname
  var body: some View {
    let depth: Int = pathname
    Text(\"\\(depth)\")
  }
}
";
    let out = compile(source, "Crumb.bloom", &Options::default());
    assert!(!out.diagnostics.is_empty(), "a String read as an Int:\n{}", out.code);
    assert!(!out.diagnostics.iter().any(|d| d.code == "B0202"), "{}", rendered(&out));
}
