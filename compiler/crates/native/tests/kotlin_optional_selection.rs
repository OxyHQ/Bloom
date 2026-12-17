//! A selection that may be empty (a `Picker` over a `String?`, as SwiftUI's optional selection): the checker types
//! `Binding(get: selected, set: { code in onSelect(code) })`, whose getter is a `String?`, as a binding whose setter takes a chosen
//! `String`. Kotlin read both lambdas as one `Binding<String?>` and refused `onSelect(code)` (a type mismatch): the binding is the
//! runtime's `optionalBinding`, which hands its setter only a value. A binding whose value is optional, or never `none`, is unchanged.

use std::path::PathBuf;

fn emit(tag: &str, source: &str) -> String {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-optional-selection-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Choice");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Choice\",\n  platforms: [.android(26)],\n  targets: [.module(\"Choice\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Choice.bloom"), source).expect("source");
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<String> = problems.into_iter().map(|p| p.message).collect();
    assert!(problems.is_empty(), "{problems:?}");
    files.iter().map(|f| f.text.clone()).collect()
}

#[test]
fn a_picker_over_an_optional_selection_hands_its_setter_a_value() {
    let text = emit(
        "picker",
        "public struct CountryChoice: View {\n  let selected: String?\n  let onSelect: (String) -> Void\n  var body: some View {\n    \
         Picker(Binding(get: selected, set: { code in onSelect(code) })) {\n      Option(\"es\", \"Spain\")\n      Option(\"fr\", \"France\")\n    }\n    \
         .placeholder(\"Country\")\n  }\n}\n",
    );
    assert!(text.contains("Picker(optionalBinding({ selected }, { code -> onSelect(code) })"), "{text}");
}

#[test]
fn a_binding_of_an_optional_value_or_of_a_value_stays_a_binding() {
    let text = emit(
        "plain",
        "public struct Choices: View {\n  @State var country: String? = none\n  @State var name: String = \"\"\n  var body: some View {\n    VStack {\n      \
         Picker($country) {\n        Option(\"es\", \"Spain\")\n      }\n      \
         Picker(Binding(get: name, set: { value in name = value })) {\n        Option(\"a\", \"A\")\n      }\n    }\n  }\n}\n",
    );
    assert!(text.contains("Picker(Binding({ country }, { country = it })"), "{text}");
    assert!(text.contains("Picker(Binding({ name }, { value ->"), "{text}");
    assert!(!text.contains("optionalBinding"), "{text}");
}

/// A getter that is never `none` where a `Binding<Double>` is wanted (Mention's clip trim `Slider`, `part.start` a `Double`): the checker
/// reads it against the optional it allows, and the binding stays a `Binding<Double>`, never `optionalBinding`'s `Binding<Double?>`.
#[test]
fn a_getter_that_is_never_none_stays_a_binding() {
    let text = emit(
        "slider",
        "public struct Part {\n  public let start: Double\n  public let end: Double\n  public let duration: Double\n}\n\
         public struct Trim: View {\n  let part: Part\n  let onTrim: (Double) -> Void\n  var body: some View {\n    \
         VStack {\n      Slider(Binding(get: part.start, set: { v in onTrim(v) }), \"Starts at\")\n        .bounds(0.0, part.duration)\n      \
         Slider(Binding(get: part.end > 0.0 ? part.end : part.duration, set: { v in onTrim(v) }), \"Ends at\")\n        .bounds(0.0, part.duration)\n    }\n  }\n}\n",
    );
    assert!(text.contains("Slider(Binding({ part.start }, { v -> onTrim(v) })"), "{text}");
    assert!(text.contains("Slider(Binding({ (if (part.end > 0.0) part.end else part.duration) }"), "{text}");
    assert!(!text.contains("optionalBinding"), "{text}");
}

/// A getter that is `none` in one branch (`chosen ? "es" : none`, nothing chosen yet) is an optional selection too.
#[test]
fn a_getter_that_is_none_in_a_branch_hands_its_setter_a_value() {
    let text = emit(
        "branch",
        "public struct Choice: View {\n  let chosen: Bool\n  let onSelect: (String) -> Void\n  var body: some View {\n    \
         Picker(Binding(get: chosen ? \"es\" : none, set: { code in onSelect(code) })) {\n      Option(\"es\", \"Spain\")\n    }\n  }\n}\n",
    );
    assert!(text.contains("Picker(optionalBinding({ "), "{text}");
}
