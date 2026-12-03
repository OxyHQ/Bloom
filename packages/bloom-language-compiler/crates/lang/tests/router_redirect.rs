//! `Redirect(to: href)`: a view that draws nothing and, when it appears, replaces the route on
//! screen with `href`, the language router's `<Redirect href>` (expo-router's, a deck panel's own
//! on the web).

use bloom_lang::{Options, compile};

const GATE: &str = "public struct Gate: View {
  let signedIn: Bool
  let next: String
  var body: some View {
    if signedIn {
      Redirect(to: next)
    } else {
      Redirect(to: \"/login\")
    }
  }
}
";

fn rendered(output: &bloom_lang::Output) -> String {
    output.diagnostics.iter().map(|d| d.rendered.as_str()).collect::<Vec<_>>().join("\n")
}

#[test]
fn a_redirect_is_the_routers_redirect_to_the_path() {
    let out = compile(GATE, "Gate.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("Embed($jsx($Redirect, { href: next }))"), "{}", out.code);
    assert!(out.code.contains("Embed($jsx($Redirect, { href: \"/login\" }))"), "{}", out.code);
    assert!(
        out.code.contains("import { Redirect as $Redirect } from \"@oxy.so/bloom-language/router\";"),
        "{}",
        out.code
    );
}

#[test]
fn a_redirect_takes_one_path_labelled_to() {
    for call in ["Redirect(\"/login\")", "Redirect(href: \"/login\")", "Redirect(to: \"/a\", replace: true)"]
    {
        let source = format!("public struct Gate: View {{\n  var body: some View {{\n    {call}\n  }}\n}}\n");
        let out = compile(&source, "Gate.bloom", &Options::default());
        assert!(out.diagnostics.iter().any(|d| d.code == "B0207"), "{call}:\n{}", rendered(&out));
    }
    let source = "public struct Gate: View {\n  var body: some View {\n    Redirect(to: 42)\n  }\n}\n";
    let out = compile(source, "Gate.bloom", &Options::default());
    assert!(!out.diagnostics.is_empty(), "an Int as the path:\n{}", out.code);
}

/// A file that imports a `Redirect` of its own (Mention's `@/lib/navigation/router`) calls that
/// one, as written: a name in scope is never the built-in.
#[test]
fn an_imported_redirect_of_the_files_own_stays_its_own() {
    let source = "import { Redirect } from \"@/lib/navigation/router\"
public struct Gate: View {
  var body: some View {
    Redirect(href: \"/login\")
  }
}
";
    let out = compile(source, "Gate.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(!out.code.contains("$Redirect"), "{}", out.code);
    assert!(out.code.contains("import { Redirect } from \"@/lib/navigation/router\";"), "{}", out.code);
}
