//! An app's renderers and values keep their types across module and SwiftUI boundaries.

fn emit(tag: &str, source: &str) -> String {
    emit_modules(tag, ".module(\"Views\")", &[("Views/Views.bloom", source)])
}

fn emit_modules(tag: &str, modules: &str, sources: &[(&str, &str)]) -> String {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR"))
        .join(format!("swift-values-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (name, source) in sources {
        let path = root.join("Sources").join(name);
        std::fs::create_dir_all(path.parent().unwrap()).expect("package");
        std::fs::write(path, source).expect("source");
    }
    std::fs::write(
        root.join("Package.bloom"),
        format!("let package = Package(\n  name: \"Views\",\n  platforms: [.iOS(17)],\n  targets: [{modules}]\n)\n"),
    )
    .expect("manifest");
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<&str> = problems.iter().map(|p| p.message.as_str()).collect();
    assert!(problems.is_empty(), "{problems:?}");
    files.into_iter().map(|f| f.text).collect()
}

#[test]
fn a_state_module_can_keep_renderers_without_declaring_a_view() {
    let source = r#"
@MainActor
public final class Registry {
  private var builders: [String: (String) -> View] = [:]
  public func lookup(_ key: String) -> ((String) -> View)? { builders[key] }
}
"#;
    let code = emit("registry", source);
    assert!(code.contains("import protocol SwiftUI.View"), "{code}");
}

#[test]
fn optional_json_and_array_chains_use_the_checked_base() {
    let source = r#"
public struct Record {
  public let result: JSONValue?
  public let rows: [String]?
}
public func file(_ item: Record) -> JSONValue? {
  if item.result != none { return item.result?["filename"] }
  return none
}
public func row(_ item: Record) -> String? {
  if item.rows != none && !item.rows.isEmpty { return item.rows[0] }
  return none
}
public func optionalRow(_ item: Record) -> String? { item.rows?[0] }
public func optional(_ item: Record) -> JSONValue? {
  item.result?["filename"]
}
"#;
    let code = emit("chain", source);
    for expected in [
        r#"item.result!.read("filename")"#,
        "item.rows![0]",
        "item.rows?[0]",
        r#"item.result?.read("filename")"#,
    ] {
        assert!(code.contains(expected), "missing {expected} in {code}");
    }
    assert!(!code.contains("!?"), "{code}");
}

#[test]
fn a_responsive_variant_configures_the_concrete_stack_before_generic_modifiers() {
    let source = r#"
public struct Actions: View {
  public var body: some View {
    HStack(spacing: .sm) { Text("Photo") }
      .frame(width: .full)
      .when(.sm) { v in v.axis(.horizontal).spacing(.xxs) }
  }
}
"#;
    let code = emit("stack", source);
    for part in [".bloomConfigured(", ".axis(.horizontal)", ".spacing(.xxs)", ".bloomFrame("] {
        assert!(code.contains(part), "missing {part} in {code}");
    }
    assert!(code.find(".bloomConfigured(") < code.find(".bloomFrame("), "{code}");
}

#[test]
fn a_rounded_double_is_still_a_double_until_explicit_conversion() {
    let source = r#"
public func whole(_ value: Double) -> Bool { value == value.floor() }
public func ceiling(_ value: Double) -> Double { value.ceil() }
public func trunc(_ value: Double) -> Double { value.truncated() }
"#;
    let code = emit("round", source);
    for expected in ["value.bloomFloor()", "value.bloomCeil()", "value.bloomTruncated()"] {
        assert!(code.contains(expected), "missing {expected} in {code}");
    }
}

#[test]
fn the_module_selects_the_right_initializer_and_builder_slots() {
    let code = emit_modules(
        "shadow",
        r#".module("Timeline"), .module("Thread", dependencies: ["Timeline"]), .module("App", dependencies: ["Thread"])"#,
        &[
            (
                "Timeline/Screen.bloom",
                r#"
public struct RoomScreen: View {
  let name: String
  let unread: Int
  let bar: View
  public var body: some View { VStack { Text(name)
    bar } }
}
"#,
            ),
            (
                "Thread/Library.bloom",
                r#"
import Timeline

public struct Library: View {
  public var body: some View {
    RoomScreen(bar: Text("Menu"), unread: 2, name: "Library")
  }
}
"#,
            ),
            (
                "App/Room.bloom",
                r#"
struct RoomScreen: View {
  let bar: String
  let name: String
  var body: some View { Text(bar) }
}
struct AppPage: View {
  var body: some View { RoomScreen(name: "Room", bar: "Route") }
}
"#,
            ),
        ],
    );
    for call in
        [r#"RoomScreen(name: "Library", unread: 2, bar: { "#, r#"RoomScreen(bar: "Route", name: "Room")"#]
    {
        assert!(code.contains(call), "missing {call} in {code}");
    }
}

#[test]
fn optional_view_factories_group_their_contents_without_turning_callbacks_into_builders() {
    let code = emit(
        "menu",
        r#"
struct Actions: View {
  var more: (() -> View)? = none
  var dismiss: (() -> Void)? = none
  var body: some View { Text("Actions") }
}

struct Read: View {
  let canReply: Bool
  let close: () -> Void
  var body: some View {
    Actions(more: {
      if canReply { Text("Reply") }
      Text("Copy")
    }, dismiss: { close() })
  }
}
"#,
    );
    assert!(code.contains("more: {") && code.contains("Group {\n        if canReply"), "{code}");
    assert!(code.contains("dismiss: { close() }"), "{code}");
}

#[test]
fn a_field_keeps_its_label_options_and_control() {
    let code = emit(
        "field",
        r#"
public struct Details: View {
  @State var name: String = ""
  let issue: String?
  public var body: some View {
    Field("Name") { TextField($name, "Your name") }
      .description("Shown with your messages")
      .error(issue)
      .required()
      .multiple(false)
  }
}
"#,
    );
    for expected in [
        r#"Field("Name") {"#,
        r#"TextField($name, "Your name")"#,
        r#".description("Shown with your messages")"#,
        ".error(issue)",
        ".required(",
        ".multiple(false)",
    ] {
        assert!(code.contains(expected), "missing {expected} in {code}");
    }
}

#[test]
fn the_state_that_remembers_a_presentation_origin_needs_the_namespace_import() {
    let code = emit(
        "origin",
        r#"
@Observable
public final class Origin {
  var source: Namespace? = none
  public func present(from: Namespace?) { source = from }
}
"#,
    );
    assert!(code.contains("var source: Namespace.ID?"), "{code}");
    assert!(code.contains("import struct SwiftUI.Namespace\n"), "{code}");
}

#[test]
fn a_bottom_sheet_value_configures_its_presentation_without_erasing_its_type() {
    let code = emit(
        "sheet",
        r#"
struct CardScreen: View {
  @Namespace private var origin
  var body: some View {
    BottomSheet { Text("Ready") }
      .glassID("editor", origin)
      .glassTransition(.matchedGeometry)
      .sizing(.fill)
      .label("Editor")
  }
}
"#,
    );
    for modifier in [".glassID(\"editor\", origin)", ".glassTransition(.matchedGeometry)", ".sizing(.fill)"] {
        assert!(code.contains(modifier), "{modifier}\n{code}");
    }
}

#[test]
fn an_async_fallback_of_an_optional_is_lazy_without_a_synchronous_autoclosure() {
    let code = emit(
        "coalesce",
        r#"
func fetch() async throws -> String { "new" }
public func cached(_ known: String?) async -> String? {
  known ?? (try? await fetch())
}
public func required(_ known: String?) async throws -> String {
  known ?? (try await fetch())
}
public func local(_ known: String?) -> String {
  known ?? "default"
}
"#,
    );
    assert_eq!(code.matches("await bloomCoalesce(").count(), 2, "{code}");
    assert_eq!(code.matches("try await bloomCoalesce(").count(), 1, "{code}");
    assert!(code.contains("known ?? \"default\""), "{code}");
}
