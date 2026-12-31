//! `DatePicker` and `TimeField` on the DOM renderer: the runtime's nodes over the day's and the time's bindings, their own options
//! (the bounds, the unavailable days, the step, how a time is drawn, the language) each the runtime's own modifier, no longer B0960.

use bloom_lang::{Options, compile};

#[test]
fn a_date_picker_and_a_time_field_are_the_runtimes_nodes_with_their_own_options() {
    let source = "public struct When: View {\n  let earliest: Date? = none\n  @State private var day: Date? = none\n  @State private var time: String? = none\n  @State private var open = false\n  public var body: some View {\n    VStack {\n      DatePicker($day)\n        .bounds(earliest, none)\n        .unavailable { d in d == earliest }\n        .placeholder(\"Day\")\n        .presented($open)\n        .locale(\"es\")\n      TimeField($time).step(15).bounds(\"09:00\", \"18:00\").placeholder(\"Time\")\n    }\n  }\n}\n";
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, "When.bloom", &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for expected in [
        "DatePicker([day, setDay] as const)",
        "m$bounds(",
        "m$unavailable(",
        "m$presented(",
        "m$locale(",
        "TimeField([time, setTime] as const)",
        "m$step(",
    ] {
        assert!(out.code.contains(expected), "{expected}\n{}", out.code);
    }
}

#[test]
fn a_fields_caret_and_key_commands_are_the_runtimes_modifiers() {
    let source = "public struct Box: View {\n  @State private var text = \"\"\n  @State private var at = 0\n  public var body: some View {\n    TextEditor($text, \"Post\").caret($at).onKeyCommand { key in key == \"Enter\" }\n  }\n}\n";
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, "Box.bloom", &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$onKeyCommand(m$caret(TextEditor("), "{}", out.code);
    assert!(out.code.contains("[at, setAt] as const)"), "{}", out.code);
}

#[test]
fn a_search_can_carry_the_insertion_point_between_panels() {
    let source = r#"public struct Box: View {
  @State private var query = ""
  @State private var at = 0
  public var body: some View { Search($query).caret($at) }
}
"#;
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, "Box.bloom", &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$caret(Search("), "{}", out.code);
    assert!(out.code.contains("[at, setAt] as const)"), "{}", out.code);
}
