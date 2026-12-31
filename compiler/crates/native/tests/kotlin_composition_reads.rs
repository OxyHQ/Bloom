//! What reads the composition on Kotlin, where `bloom check` passed and kotlinc refused it (Inbosh's list, 2026-12-17):
//!
//! - A function that gives back a theme colour (`func fill(_ t: Tone) -> Color { .error }`) reads `Colors.error`, a composable getter:
//!   it is `@Composable @ReadOnlyComposable` too, as the getters are, so a view's body calls it ("@Composable invocations can only
//!   happen from the context of a @Composable function").
//! - A parameter that gives back a view or none (`row: (Item) -> View?`) is a composable lambda: its closure may call the view's own
//!   functions, which compose, and a view it draws is handed back as the lambda that draws it.

use std::path::PathBuf;

fn package(tag: &str, source: &str) -> PathBuf {
    let root =
        std::env::temp_dir().join(format!("bloom-native-composition-reads-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Reads");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Reads\",\n  platforms: [.iOS(17), .android(26)],\n  targets: [.module(\"Reads\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Reads.bloom"), source).expect("source");
    root
}

fn emit(tag: &str, source: &str) -> String {
    let root = package(tag, source);
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<String> = problems.into_iter().map(|p| p.message).collect();
    assert!(problems.is_empty(), "{problems:?}");
    files.iter().map(|f| f.text.clone()).collect()
}

#[test]
fn a_function_giving_back_a_theme_colour_reads_the_composition() {
    let text = emit(
        "colour",
        "public enum Kind {\n  case quiet\n  case loud\n}\n\nfunc fill(_ kind: Kind) -> Color {\n  switch kind {\n  case .quiet: return .mutedFill\n  case .loud: return .error\n  }\n}\n\nfunc label(_ kind: Kind) -> String { kind == .loud ? \"!\" : \"\" }\n\npublic struct Pane: View {\n  let kind: Kind\n\n  public var body: some View {\n    Text(label(kind)).background(fill(kind))\n  }\n}\n",
    );
    assert!(
        text.contains(
            "@Composable @ReadOnlyComposable fun fill(kind: Kind): androidx.compose.ui.graphics.Color"
        ),
        "{text}"
    );
    // A function that gives back no colour stays a plain one.
    assert!(text.contains("\nfun label(kind: Kind): String"), "{text}");
}

#[test]
fn a_parameter_giving_back_a_view_or_none_is_composable_and_its_closure_hands_back_a_view() {
    let text = emit(
        "optional-view",
        "public struct List2: View {\n  let rowFor: (String) -> View?\n\n  public var body: some View {\n    VStack {\n      if let row = rowFor(\"a\") { row }\n    }\n  }\n}\n\npublic struct Host: View {\n  let names: [String]\n\n  func row(_ n: String) -> View { Text(n) }\n\n  func maybe(_ n: String) -> View? {\n    for name in names where name == n { return row(name) }\n    return none\n  }\n\n  public var body: some View {\n    VStack {\n      List2(rowFor: { n in maybe(n) })\n      List2(rowFor: { n in Text(n) })\n    }\n  }\n}\n",
    );
    assert!(text.contains("rowFor: @Composable (String) -> (@Composable () -> Unit)?"), "{text}");
    // A closure that calls the view's function is the composable lambda as it is.
    assert!(text.contains("{ n -> maybe(n) }"), "{text}");
    // One that draws a view hands back the lambda that draws it.
    assert!(text.contains("{ n -> { Text(n) } }"), "{text}");
}

/// A caller can pass a conditional control into the leading slot of a composer. No
/// branch may draw it before its parent lays the slot out next to the text field.
#[test]
fn an_optional_view_implicitly_returns_each_branch_for_its_slot() {
    let code = emit(
        "optional-slot",
        r#"
public struct Field: View {
  let leading: View?
  var body: some View {
    HStack {
      if let leading { leading }
      Text("Write")
    }
  }
}

public struct Bar: View {
  let close: String?
  let attach: String?
  func action() -> View? {
    if let label = close {
      Text(label)
    } else if let title = attach {
      HStack { Text(title) }
    }
  }
  var body: some View { Field(leading: action()) }
}
"#,
    );
    let action = code.split("fun action()").nth(1).unwrap().split("return null").next().unwrap();
    assert_eq!(action.matches("return {").count(), 2, "{code}");
    assert!(action.contains("Text(label)") && action.contains("Text(title)"), "{code}");
}

#[test]
fn forwarding_a_view_preserves_an_absent_control() {
    let code = emit(
        "optional-forward",
        r#"
public struct Leading: View {
  let slot: View?
  let kind: Int
  let enabled: Bool

  func choose() -> View? {
    switch kind {
    case 0:
      if enabled, let label = slot { label }
    case 1:
      return Text("default")
    default:
      return none
    }
  }

  func forwarded() -> View? { choose() }
  func conditional() -> View? { enabled ? choose() : none }
  func stored() -> View? { return slot }
  var body: some View {
    if let control = forwarded() { control }
  }
}
"#,
    );
    let body = |name| code.split(name).nth(1).unwrap().split("@Composable fun ").next().unwrap();
    let choose = body("fun choose()");
    assert!(choose.contains("return {") && choose.contains("Text(\"default\")"), "{code}");
    assert!(choose.contains("return label") || choose.contains("label()"), "{code}");
    assert!(body("fun forwarded()").contains("return choose()"), "{code}");
    assert!(body("fun stored()").contains("return slot"), "{code}");
    assert!(body("fun conditional()").contains("return (if (enabled) choose() else null)"), "{code}");
}
