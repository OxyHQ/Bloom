//! `@Environment(\.locale)` and an `@Observable` model bound where the view draws, on the DOM renderer
//! (Mention's DOM gaps, G15): both were B0960.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, Renderer, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("Settings"),
  ]
)
"#;

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom-observable-locale").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn dom() -> Options {
    Options { renderer: Renderer::Dom, platform: Some(bloom_lang::Platform::Web), ..Options::default() }
}

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root = package(name, &[("Package.bloom", MANIFEST), ("Sources/Settings/View.bloom", source)]);
    let path = root.join("Sources/Settings/View.bloom");
    compile(&std::fs::read_to_string(&path).unwrap(), &path.to_string_lossy(), &dom())
}

const MODEL: &str = "@Observable\npublic final class Counter {\n  public var count: Int = 0\n  public var label: String = \"n\"\n  public static let shared = Counter()\n  public init() {}\n  public func bump() { count += 1 }\n}\n";

/// `@Environment(\.locale)` is the locale the strings are shown in, observed as `String(localized:)` is.
#[test]
fn the_locale_is_observed_like_the_localised_strings() {
    let source = "public struct Greeting: View {\n  @Environment(\\.locale) private var locale\n  public var body: some View {\n    Text(locale.identifier)\n  }\n}\n";
    let out = build("locale", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(
        out.code.contains(
            "const locale$id = $observe(($prev, $onChange) => observeLocalization($onChange, $prev));"
        ),
        "{}",
        out.code
    );
    assert!(
        out.code.contains("const locale = $derive(() => ({ identifier: locale$id() }));"),
        "{}",
        out.code
    );
    assert!(out.code.contains("Text($r(() => locale().identifier))"), "{}", out.code);
    assert!(out.code.contains("LocaleObservation.bloom\""), "{}", out.code);
}

/// A model a body `let` binds is subscribed where it is bound, for the fields the view reads of it.
#[test]
fn a_model_bound_in_the_body_is_observed() {
    let source = format!(
        "{MODEL}\npublic struct Tally: View {{\n  public var body: some View {{\n    let c = Counter.shared\n    Text(\"\\(c.count)\")\n  }}\n}}\n"
    );
    let out = build("body-let", &source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("const c$observed = $observed(() => c, [\"count\"]);"), "{}", out.code);
    assert!(out.code.contains("c$observed().count"), "{}", out.code);
}

/// An `if let` that binds a model observes it inside the branch, and its reads go through that.
#[test]
fn a_model_bound_by_if_let_is_observed() {
    let source = format!(
        "{MODEL}\npublic struct Maybe: View {{\n  @State private var model: Counter? = none\n  public var body: some View {{\n    if let m = model {{\n      Text(m.label)\n    }}\n  }}\n}}\n"
    );
    let out = build("if-let", &source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("$observed(() => $t0(), [\"label\"])"), "{}", out.code);
    assert!(out.code.contains("$t1()!.label"), "{}", out.code);
}

/// A row's item that is a model is observed in the row.
#[test]
fn a_model_that_is_a_rows_item_is_observed() {
    let source = format!(
        "{MODEL}\npublic struct Many: View {{\n  let models: [Counter]\n  public var body: some View {{\n    VStack {{\n      for m in models {{ Text(\"\\(m.count)\") }}\n    }}\n  }}\n}}\n"
    );
    let out = build("row", &source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(
        out.code.contains("(m, $index) => { const $t0 = $observed(() => m(), [\"count\"]);"),
        "{}",
        out.code
    );
}

/// A model only a handler reads (a method's `if let`) is read when it runs: nothing to subscribe, no error.
#[test]
fn a_model_only_a_handler_reads_needs_no_subscription() {
    let source = format!(
        "{MODEL}\npublic struct Press: View {{\n  @State private var player: Counter? = none\n  func toggle() {{\n    if let p = player {{\n      if p.count > 0 {{ p.bump() }}\n    }}\n  }}\n  public var body: some View {{ Text(\"h\").onPress {{ toggle() }} }}\n}}\n"
    );
    let out = build("handler", &source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(!out.code.contains("$observed("), "{}", out.code);
}

/// A state's model that a method the body draws reads (Mention's Clips: `status()` reads `model.loading`) is observed
/// before the method, so the method reads it through the observation and what it drew follows the model.
#[test]
fn a_states_model_read_by_a_method_is_observed() {
    let source = format!(
        "{MODEL}\npublic struct Reels: View {{\n  @State private var model = Counter()\n  func status() -> View {{\n    if model.count > 0 {{ Text(\"some\") }} else {{ Text(\"none\") }}\n  }}\n  public var body: some View {{ status() }}\n}}\n"
    );
    let out = build("state-method", &source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let observed = out.code.find("const model$observed = $observed(() => model(), [\"count\"]);");
    let method = out.code.find("const status");
    assert!(observed.is_some() && observed < method, "{}", out.code);
    assert!(out.code.contains("model$observed().count > 0"), "{}", out.code);
}
