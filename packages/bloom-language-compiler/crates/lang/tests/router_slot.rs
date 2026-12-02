//! `Slot()`: where a layout draws the route below it, with no navigator of its own, the language
//! router's `<Slot />` (expo-router's, a deck panel's own on the web).

use bloom_lang::{Options, compile};

fn rendered(output: &bloom_lang::Output) -> String {
    output.diagnostics.iter().map(|d| d.rendered.as_str()).collect::<Vec<_>>().join("\n")
}

#[test]
fn a_layouts_slot_is_the_routers_slot() {
    let source = "public struct SettingsLayout: Layout {\n  var body: some View { Slot() }\n}\n";
    let out = compile(source, "SettingsLayout.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("Embed($jsx($Slot, {}))"), "{}", out.code);
    assert!(
        out.code.contains("import { Slot as $Slot, layout } from \"@oxy.so/bloom-language/router\";"),
        "{}",
        out.code
    );
}

#[test]
fn a_slot_sits_anywhere_in_a_layouts_body() {
    let source = "public struct SettingsLayout: Layout {
  var body: some View {
    VStack {
      Text(\"Settings\")
      Slot()
    }
  }
}
";
    let out = compile(source, "SettingsLayout.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("Embed($jsx($Slot, {}))"), "{}", out.code);
}

#[test]
fn a_slot_takes_no_arguments() {
    for call in ["Slot(\"main\")", "Slot(name: \"main\")", "Slot { Text(\"x\") }"] {
        let source = format!("public struct L: Layout {{\n  var body: some View {{\n    {call}\n  }}\n}}\n");
        let out = compile(&source, "L.bloom", &Options::default());
        assert!(out.diagnostics.iter().any(|d| d.code == "B0207"), "{call}:\n{}", rendered(&out));
    }
}

/// A file that imports a `Slot` of its own calls that one, as written: a name in scope is never
/// the built-in.
#[test]
fn an_imported_slot_of_the_files_own_stays_its_own() {
    let source = "import { Slot } from \"expo-router\"
public struct L: Layout {
  var body: some View {
    Slot()
  }
}
";
    let out = compile(source, "L.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(!out.code.contains("$Slot"), "{}", out.code);
    assert!(out.code.contains("import { Slot } from \"expo-router\";"), "{}", out.code);
}
