//! `HoverCard` and `UserHoverCard` on the DOM: the trigger is built with the page and the card is one function the runtime calls when
//! the card opens (so a feed of a hundred posts builds none), the environment around the card is kept for it, and each modifier is
//! the runtime's own `m$…`. None is B0960.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, Renderer, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("People"),
  ]
)
"#;

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom_hover_card").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("Package.bloom", MANIFEST), ("Sources/People/Row.bloom", source)] {
        let path: PathBuf = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    let path = root.join("Sources/People/Row.bloom");
    let options =
        Options { renderer: Renderer::Dom, platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    compile(&std::fs::read_to_string(&path).unwrap(), &path.to_string_lossy(), &options)
}

#[test]
fn the_card_is_one_function_and_the_trigger_is_built_with_the_page() {
    let source = "public struct Row: View {\n  let handle: String\n  public var body: some View {\n    HoverCard(Text(handle)) {\n      VStack {\n        Text(\"card of \")\n        Text(handle)\n      }\n    }\n    .openDelay(.fast)\n    .closeDelay(\"500\")\n    .side(.top)\n    .align(.start)\n    .padded(false)\n    .label(\"Profile\")\n  }\n}\n";
    let out = build("trailing", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // The trigger is a value of the call; the card is a function of the children, built when the card opens.
    assert!(js.contains("HoverCard(Text("), "{js}");
    assert!(js.contains("() => ["), "{js}");
    assert!(js.contains("] as const)"), "{js}");
    for modifier in ["m$openDelay(", "m$closeDelay(", "m$side(", "m$align(", "m$padded(", "m$label("] {
        assert!(js.contains(modifier), "{modifier}: {js}");
    }
    assert!(!js.contains("\"react"), "{js}");
}

#[test]
fn a_card_given_as_the_second_argument_is_lazy_too() {
    let source = "public struct Row: View {\n  public var body: some View {\n    HoverCard(Text(\"@ada\"), Text(\"Ada\"))\n  }\n}\n";
    let out = build("positional", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("HoverCard(Text(\"@ada\"), () => ["), "{}", out.code);
}

#[test]
fn the_environment_around_the_card_is_kept_for_when_it_opens() {
    let source = "public struct Row: View {\n  public var body: some View {\n    HoverCard(Button(\"Open\") { }) {\n      Button(\"Follow\") { }\n    }\n    .controlSize(.sm)\n  }\n}\n";
    let out = build("environment", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    // The card's function builds its content inside `$provide`, as an error boundary's does.
    assert!(out.code.contains("() => $provide("), "{}", out.code);
}

#[test]
fn the_profile_card_is_the_runtimes_with_its_options() {
    let source = "public struct Row: View {\n  let name: String\n  let loading: Bool\n  public var body: some View {\n    HoverCard(Text(name)) {\n      UserHoverCard(name, { username: \"ada\", bio: \"Analyst\", loading: loading, stats: [{ label: \"Followers\", value: \"1.2K\" }], action: Button(\"Follow\") { }, footer: Text(\"Activity\") })\n    }\n  }\n}\n";
    let out = build("profile", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("UserHoverCard("), "{}", out.code);
}

#[test]
fn the_activity_graph_is_the_runtimes_with_its_modifiers() {
    let source = "public struct Row: View {\n  let days: [ActivityDay]\n  public var body: some View {\n    ActivityHeatmap(days).days(119).endDate(\"2026-12-06\").cellSize(\"11\").spacing(\"3\").weekStart(1)\n  }\n}\npublic struct ActivityDay {\n  public var date: String\n  public var count: Int\n}\n";
    let out = build("heatmap", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for modifier in ["ActivityHeatmap(", "m$days(", "m$endDate(", "m$cellSize(", "m$spacing(", "m$weekStart("]
    {
        assert!(out.code.contains(modifier), "{modifier}: {}", out.code);
    }
}
