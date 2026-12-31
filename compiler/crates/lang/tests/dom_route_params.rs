//! A screen's route values are reactive reads on the DOM (`docs/panel-navigation.md`): the stack hands a screen a live route, and the arm of a
//! `switch` on a reactive value reads what its pattern binds through the value while the arm holds, so a screen that stays for another address of
//! its case (a replace, `@reuse`) gets the new values in place, the arm drawn again only when the case changes.

use bloom_lang::{Options, Platform, compile};

fn web(source: &str) -> bloom_lang::Output {
    let options = Options { platform: Some(Platform::Web), ..Options::default() };
    compile(source, "screens.bloom", &options)
}

const SOURCE: &str = r#"public enum Route: Routable {
  case home
  @route("/watch/:id/:mediaIndex")
  @reuse
  case watch(id: String, mediaIndex: Int?)
}

struct Watch: View {
  let id: String
  let mediaIndex: Int?
  var body: some View { Text(id) }
}

public struct RouteScreen: View {
  public let route: Route

  public var body: some View {
    switch route {
    case .home:
      Text("home")
    case let .watch(id, mediaIndex):
      Watch(id: id, mediaIndex: mediaIndex)
    }
  }
}
"#;

/// The arm's values are getters over the held route: `Watch`'s `id` follows the route while the arm stays drawn.
#[test]
fn a_switch_arm_reads_its_bound_values_through_the_route() {
    let out = web(SOURCE);
    assert!(
        out.diagnostics.iter().all(|d| d.severity != bloom_lang::Severity::Error),
        "{:#?}",
        out.diagnostics
    );
    let js = out.code;
    // The branch is keyed by the case alone.
    assert!(js.contains("$switch(() => (props.route.kind === \"home\") ? 0 : "), "{js}");
    // The arm holds the route while it is its case, and each bound name is read through it, in a getter.
    assert!(
        js.contains("$unwrapped(() => (props.route.kind === \"watch\") ? props.route : undefined)"),
        "{js}"
    );
    assert!(js.contains("get id() {"), "{js}");
    assert!(js.contains("get mediaIndex() {"), "{js}");
    assert!(!js.contains("Watch({ id: (props.route"), "the value is no longer read once: {js}");
}

/// A `switch` on a constant reads its values once, as before: nothing to follow.
#[test]
fn a_switch_on_a_constant_binds_its_values_once() {
    let source = SOURCE.replace("switch route {", "switch Route.watch(id: \"a\", mediaIndex: none) {");
    let out = web(&source);
    assert!(!out.code.contains("$unwrapped(() =>"), "{}", out.code);
}

/// A helper returning one screen per case must behave like the same switch in a body.
/// Updating a message inside a chat still picks the chat arm and keeps its editor.
#[test]
fn a_screen_helper_keeps_the_view_while_its_switch_stays_on_the_same_case() {
    let source = SOURCE
        .replace("switch route {", "content()\n  }\n\n  private func content() -> View {\n    switch route {")
        .replace("Text(\"home\")", "return Text(\"home\")")
        .replace("Watch(id: id,", "return Watch(id: id,");
    let out = web(&source);
    assert!(
        out.diagnostics.iter().all(|d| d.severity != bloom_lang::Severity::Error),
        "{:#?}",
        out.diagnostics
    );
    let js = out.code;
    assert!(js.contains("$choose(() => (props.route.kind === \"home\") ? 0 : "), "{js}");
    assert!(
        js.contains("$unwrapped(() => (props.route.kind === \"watch\") ? props.route : undefined)"),
        "{js}"
    );
    assert!(js.contains("get id() {"), "{js}");
    assert!(js.contains("get mediaIndex() {"), "{js}");
}

#[test]
fn a_direct_return_in_each_branch_keeps_a_message_bar() {
    let source = r#"public struct Reader: View {
  public let request: Bool
  public var body: some View { bar() }
  private func bar() -> View {
    if request { return Text("Accept") }
    return Text("Type")
  }
}
"#;
    let out = web(source);
    assert!(
        out.diagnostics.iter().all(|d| d.severity != bloom_lang::Severity::Error),
        "{:#?}",
        out.diagnostics
    );
    assert!(out.code.contains("$choose(() => (props.request) ? 0 : 1"), "{}", out.code);
    // An early exit with work to do, rather than a choice of two views, stays ordinary code.
    let other = web(&source.replace("return Text(\"Accept\")", "let a = 1\n    return Text(String(a))"));
    assert!(
        other.diagnostics.iter().all(|d| d.severity != bloom_lang::Severity::Error),
        "{:#?}",
        other.diagnostics
    );
    assert!(!other.code.contains("$choose("), "{}", other.code);
}
