//! Swift's compile-time conditionals (spec 2.4): `#if DEBUG`, `#if os(…)`, `#elseif`, `#else`,
//! `#endif`. A build keeps its active branches, the formatter every branch.

use bloom_lang::{Options, Platform, compile};

fn build(source: &str, platform: Option<Platform>, debug: bool) -> bloom_lang::Output {
    compile(source, "Probe.bloom", &Options { platform, debug: Some(debug), ..Options::default() })
}

fn ok(source: &str, platform: Option<Platform>, debug: bool) -> String {
    let out = build(source, platform, debug);
    assert!(
        out.diagnostics.is_empty(),
        "{}",
        out.diagnostics.iter().map(|d| d.rendered.clone()).collect::<String>()
    );
    out.code
}

const ITEMS: &str = r#"#if os(web)
import { webOnly } from "./web-only"
public func platformName() -> String { "web" }
#elseif os(iOS)
public func platformName() -> String { "iOS" }
#else
public func platformName() -> String { "Android" }
#endif

#if DEBUG
public let verbose = true
#else
public let verbose = false
#endif
"#;

#[test]
fn a_build_keeps_the_branches_its_platform_and_configuration_select() {
    let web = ok(ITEMS, Some(Platform::Web), true);
    assert!(web.contains("\"web\"") && !web.contains("\"iOS\"") && !web.contains("\"Android\""), "{web}");
    assert!(web.contains("verbose = true"), "{web}");
    let ios = ok(ITEMS, Some(Platform::Ios), false);
    assert!(ios.contains("\"iOS\"") && !ios.contains("\"web\""), "{ios}");
    assert!(ios.contains("verbose = false"), "{ios}");
    let android = ok(ITEMS, Some(Platform::Android), false);
    assert!(android.contains("\"Android\"") && !android.contains("\"iOS\""), "{android}");
}

#[test]
fn an_import_in_an_inactive_branch_is_not_read() {
    let ios = ok(ITEMS, Some(Platform::Ios), false);
    assert!(!ios.contains("web-only"), "{ios}");
    let web = ok(ITEMS, Some(Platform::Web), false);
    assert!(web.contains("from \"./web-only\""), "{web}");
}

#[test]
fn statements_builder_children_and_modifiers_take_conditionals() {
    let source = r#"public struct Probe: View {
  var body: some View {
    VStack {
      Text("always")
      #if DEBUG
      Text("debug build")
      #endif
      Text("chained")
        #if os(web)
        .padding(.sm)
        #endif
    }
  }
}

public func total() -> Int {
  var n = 1
  #if DEBUG
  n += 10
  #else
  n += 100
  #endif
  return n
}
"#;
    let debug = ok(source, Some(Platform::Web), true);
    assert!(debug.contains("debug build") && debug.contains(".padding(") && debug.contains("10"), "{debug}");
    assert!(!debug.contains("100"), "{debug}");
    let release = ok(source, Some(Platform::Ios), false);
    assert!(!release.contains("debug build") && !release.contains(".padding("), "{release}");
    assert!(release.contains("100"), "{release}");
}

#[test]
fn a_build_without_a_platform_reports_an_os_test() {
    let out = build(ITEMS, None, false);
    assert!(out.diagnostics.iter().any(|d| d.code == "B0112"), "{:?}", out.diagnostics);
    // `DEBUG` alone needs none: it is `dev` unless set.
    let debug_only = "#if DEBUG\npublic let verbose = true\n#else\npublic let verbose = false\n#endif\n";
    let out = compile(debug_only, "Probe.bloom", &Options { dev: true, ..Options::default() });
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(out.code.contains("verbose = true"), "{}", out.code);
}

/// `bloom-lang-dts` names no platform: it builds a file that tests `os(…)` for each one and writes
/// their declarations when they agree (js/dts.js). A view that tests it inside its body declares
/// the same on every platform (Mention's AccountInfoScreen and FeedHeader, compiler 1.16.0).
#[test]
fn a_view_that_tests_os_in_its_body_declares_the_same_on_every_platform() {
    let source = r#"public struct Greeting: View {
  let name: String

  var body: some View {
    #if os(web)
    Text("Hello, \(name), on the web")
    #else
    Text("Hello, \(name)")
    #endif
  }
}
"#;
    let dts = |platform| {
        let out = build(source, Some(platform), false);
        assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
        out.dts.expect("declarations")
    };
    let web = dts(Platform::Web);
    assert!(web.contains("export declare const Greeting"), "{web}");
    assert_eq!(dts(Platform::Android), web);
    assert_eq!(dts(Platform::Ios), web);
    // Without a platform, the build reports the test (B0112), which is what js/dts.js reads.
    assert!(build(source, None, false).diagnostics.iter().any(|d| d.code == "B0112"));
}

#[test]
fn a_check_without_a_platform_checks_every_branch() {
    let source =
        "#if os(Android)\npublic let n: Int = \"not a number\"\n#else\npublic let n: Int = 1\n#endif\n";
    let checked = bloom_lang::check(source, "Probe.bloom", &Options::default());
    assert_eq!(
        checked.diagnostics.iter().filter(|d| d.code.starts_with("B02")).count(),
        1,
        "{:?}",
        checked.diagnostics
    );
    assert!(!checked.diagnostics.iter().any(|d| d.code == "B0112"), "{:?}", checked.diagnostics);
}

#[test]
fn malformed_conditionals_are_errors() {
    for (source, says) in [
        ("#if DEBUG\npublic let a = 1\n", "no `#endif`"),
        ("public let a = 1\n#endif\n", "without its `#if`"),
        ("#if\npublic let a = 1\n#endif\n", "needs a condition"),
        ("#if DEBUG\n#else\n#else\n#endif\n", "after the `#else`"),
        ("#if canImport(UIKit)\n#endif\n", "not a condition Bloom reads"),
    ] {
        let out = build(source, Some(Platform::Web), true);
        assert!(
            out.diagnostics.iter().any(|d| d.code == "B0111" && d.message.contains(says)),
            "{source}: {:?}",
            out.diagnostics
        );
    }
}

#[test]
fn a_lowercase_platform_warns_with_swifts_spelling() {
    let out =
        build("#if os(ios)\npublic let a = 1\n#else\npublic let a = 2\n#endif\n", Some(Platform::Ios), false);
    let warning = out.warnings.iter().find(|d| d.code == "B0111").expect("a warning");
    assert_eq!(warning.fix.as_ref().map(|f| f.1.as_str()), Some("iOS"));
    // It still names the platform.
    assert!(out.code.contains("a = 1"), "{}", out.code);
}
