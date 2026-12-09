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
