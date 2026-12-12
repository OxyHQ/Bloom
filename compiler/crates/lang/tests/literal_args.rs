//! B0424: an argument the native backends read as written (`bloom_lang::literal_args::LITERAL_ARGUMENTS`), given as a value in a
//! package that builds for Android or iOS, is an error whatever platform is checked, the web's too, so `bloom check --platform
//! web` stops the push that would break the app's Android build. A package that builds for the web alone takes the value.

use bloom_lang::{Options, Platform, compile};

fn checked(source: &str, native_targets: bool) -> Vec<String> {
    let options = Options { platform: Some(Platform::Web), native_targets, ..Options::default() };
    compile(source, "Case.bloom", &options)
        .diagnostics
        .iter()
        .map(|d| if d.code == "B0424" { d.code.to_string() } else { format!("{} {}", d.code, d.message) })
        .collect()
}

fn view(body: &str, field: &str) -> String {
    format!(
        "public struct Case: View {{\n  {field}\n  @State private var open = false\n  public var body: some View {{\n    {body}\n  }}\n}}\n"
    )
}

#[test]
fn a_value_where_android_reads_a_literal_is_b0424_in_a_native_package() {
    // A sparkline's options: a record written out takes; the same record as a value is refused there, and taken on the web alone.
    let written = view("Sparkline(series, { width: 50, height: 24 })", "let series: [Double]");
    assert!(checked(&written, true).is_empty(), "{:?}", checked(&written, true));
    let value = view(
        "Sparkline(series, options)",
        "let series: [Double]\n  let options: { width: Double, height: Double }",
    );
    assert_eq!(checked(&value, true), vec!["B0424".to_string()]);
    assert!(checked(&value, false).is_empty(), "{:?}", checked(&value, false));
}

#[test]
fn every_entry_names_a_node_and_its_place() {
    for (ctor, place, _, what) in bloom_lang::literal_args::LITERAL_ARGUMENTS {
        assert!(!what.is_empty(), "{ctor}: no description");
        if let bloom_lang::literal_args::Place::Modifier(m) = place {
            assert!(!m.is_empty(), "{ctor}: an empty modifier");
        }
    }
}
