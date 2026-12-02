//! `@Environment(\.pathname)`: the path of the route on screen as a `String`, the language
//! router's `usePathname()` (expo-router's, a deck panel's own on the web).

use bloom_lang::{Options, compile};

const CRUMB: &str = "public struct Crumb: View {
  @Environment(\\.pathname) private var pathname
  var body: some View {
    Text(pathname == \"/\" ? \"Home\" : pathname)
  }
}
";

fn rendered(output: &bloom_lang::Output) -> String {
    output.diagnostics.iter().map(|d| d.rendered.as_str()).collect::<Vec<_>>().join("\n")
}

#[test]
fn the_pathname_is_the_routers_path_as_a_string() {
    let out = compile(CRUMB, "Crumb.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("const pathname = $usePathname();"), "{}", out.code);
    assert!(
        out.code.contains("import { usePathname as $usePathname } from \"@oxy.so/bloom-language/router\";"),
        "{}",
        out.code
    );
    // A hook's value, not the environment's: no `useEnvironment` read of a key.
    assert!(!out.code.contains("useEnvironment"), "{}", out.code);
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

/// A file that also imports a `usePathname` of its own (Mention's `@/lib/navigation/router`)
/// keeps it: the environment's hook is imported under a name of the compiler's.
#[test]
fn an_imported_use_pathname_of_the_files_own_stays_its_own() {
    let source = format!("import {{ usePathname }} from \"@/lib/navigation/router\"\n{CRUMB}");
    let out = compile(&source, "Crumb.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("import { usePathname } from \"@/lib/navigation/router\";"), "{}", out.code);
    assert!(out.code.contains("const pathname = $usePathname();"), "{}", out.code);
}
