//! The DOM renderer (ADR 0004, `Renderer::Dom`): a view is a function called once over signals,
//! its state reads bound where the body places them; everything else is the TypeScript backend's.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, Renderer, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("Settings"),
  ]
)
"#;

fn dom() -> Options {
    Options { renderer: Renderer::Dom, platform: Some(bloom_lang::Platform::Web), ..Options::default() }
}

fn build(root: &Path, file: &str, options: &Options) -> bloom_lang::Output {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    compile(&source, &path.to_string_lossy(), options)
}

/// ADR 0004's bench screen: Settings → Notifications.
fn settings(test: &str) -> String {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/NotificationSettings.bloom");
    let root = package(
        test,
        &[("Package.bloom", MANIFEST), ("Sources/Settings/NotificationSettings.bloom", source)],
    );
    let out = build(&root, "Sources/Settings/NotificationSettings.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    out.code
}

#[test]
fn the_bench_screen_draws_with_nothing_from_react() {
    let js = settings("the_bench_screen_draws_with_nothing_from_react");
    assert!(
        js.contains("export function NotificationSettings(props: Record<string, never> = {}): Node {"),
        "{js}"
    );
    assert!(!js.contains("\"react") && !js.contains("@oxy.so/bloom-language\""), "{js}");
    assert!(!js.contains("$c(") && !js.contains("useState"), "{js}");
    // The runtime is the package's copy, as the standard library is.
    assert!(js.contains("from \"../../.bloom/dom/index\";"), "{js}");
}

#[test]
fn state_is_signals_read_where_the_body_places_them() {
    let js = settings("state_is_signals_read_where_the_body_places_them");
    assert!(js.contains("const [prefs, setPrefs] = $signal<Prefs>("), "{js}");
    // A handler reads the value now and writes through the setter: no updater.
    assert!(js.contains("setOpened(opened() + 1);"), "{js}");
    assert!(js.contains("setPrefs(Prefs$setting(prefs(), key, on));"), "{js}");
    // The switch's value is a getter its node binds: a write updates that switch alone.
    assert!(js.contains("Toggle([$r(() => Prefs$isOn(prefs(), key)), (on: boolean) =>"), "{js}");
    // A `switch` and an `if` on state are branches keyed by the arm that holds.
    assert!(
        js.contains(
            "$switch(() => (state() === \"loading\") ? 0 : (state() === \"ready\") ? 1 : 2, [() => Loading()"
        ),
        "{js}"
    );
    assert!(
        js.contains("$switch(() => (isSaving()) ? 0 : 1, [() => m$controlSize(Loading(), \"sm\")])"),
        "{js}"
    );
}

#[test]
fn effects_follow_the_body() {
    let js = settings("effects_follow_the_body");
    let body = js.find("const $view = ").expect("the body");
    let task = js.find("$task(async ($signal: AbortSignal) => {").expect("the task");
    assert!(task > body, "{js}");
    assert!(js.contains("setPrefs(await (loadPrefs()));\nif ($signal.aborted) return;"), "{js}");
    assert!(
        js.contains(
            "$onChange<Prefs>(() => prefs(), ($a: Prefs, $b: Prefs) => $a.pushEnabled === $b.pushEnabled"
        ),
        "{js}"
    );
}

#[test]
fn modifiers_are_the_runtime_functions_in_chain_order() {
    let js = settings("modifiers_are_the_runtime_functions_in_chain_order");
    assert!(js.contains("m$corner(m$glass(m$padding(Text(\"Card glass\"), \"md\")), \"lg\")"), "{js}");
    assert!(js.contains("m$padding(m$spacing(VStack("), "{js}");
}

#[test]
fn props_derived_lets_lists_and_view_calls() {
    let root = package(
        "rows",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/Rows.bloom",
                r#"public struct Item {
  public let id: String
  public let title: String
}

struct Row: View {
  let item: Item
  var highlighted: Bool = false
  let label = "Row \(item.title)"

  var body: some View {
    Text(label).foreground(highlighted ? .primary : .foreground)
  }
}

public struct Rows: View {
  let items: [Item]
  @State private var selected = ""

  var body: some View {
    VStack {
      for item in items {
        Row(item: item, highlighted: item.id == selected).id(item.id)
      }
      Button("Clear") { selected = "" }
    }
  }
}
"#,
            ),
        ],
    );
    let out = build(&root, "Sources/Settings/Rows.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // A prop is read where it is used, its default when absent.
    assert!(
        js.contains("($props.highlighted ?? false)") || js.contains("(props.highlighted ?? false)"),
        "{js}"
    );
    // A `let` member that reads a prop is a computation.
    assert!(js.contains("const label = $derive(() => `Row ${"), "{js}");
    assert!(js.contains("Text($r(() => label()))"), "{js}");
    // A list keyed by the row's `.id`, its item a getter; a reactive prop a getter of the props.
    assert!(js.contains("$each(() => "), "{js}");
    assert!(js.contains("(item, $index) => item().id)"), "{js}");
    assert!(js.contains("get highlighted() {"), "{js}");
    if std::env::var_os("BLOOM_DOM_PRINT").is_some() {
        println!("{js}");
    }
}

#[test]
fn what_the_runtime_does_not_draw_is_an_error_naming_it() {
    let root = package(
        "unsupported",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/Chart.bloom",
                "public struct Chart: View {\n  var body: some View {\n    Avatar(\"a.png\")\n  }\n}\n",
            ),
        ],
    );
    let out = build(&root, "Sources/Settings/Chart.bloom", &dom());
    let codes: Vec<&str> = out.diagnostics.iter().map(|d| d.code).collect();
    assert_eq!(codes, ["B0960"], "{:#?}", out.diagnostics);
    assert!(out.diagnostics[0].message.contains("`Avatar`"), "{}", out.diagnostics[0].message);
    // The same module for React compiles.
    let react = build(&root, "Sources/Settings/Chart.bloom", &Options::default());
    assert!(react.diagnostics.is_empty(), "{:#?}", react.diagnostics);
}

#[test]
fn a_module_with_no_view_is_the_same_under_either_renderer() {
    let source = r#"public struct Prefs: Equatable {
  public var likes: Bool = true
}

public func toggled(_ p: Prefs) -> Prefs {
  Prefs(likes: !p.likes)
}

public enum Tab: String {
  case home
  case settings
}
"#;
    let root = package("logic", &[("Package.bloom", MANIFEST), ("Sources/Settings/Logic.bloom", source)]);
    let react = build(
        &root,
        "Sources/Settings/Logic.bloom",
        &Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() },
    );
    let dom = build(&root, "Sources/Settings/Logic.bloom", &dom());
    assert!(react.diagnostics.is_empty() && dom.diagnostics.is_empty());
    assert_eq!(react.code, dom.code);
    assert_eq!(react.dts, dom.dts);
}

/// A platform API the web runs without its native module (`DocumentPicker.pick`): compiled for the
/// DOM, the standard library's module reaches no TurboModule bridge (the DOM bundle has no React
/// Native, and rejects one), while a React Native build keeps it; an app view calling the picker
/// compiles for the DOM.
#[test]
fn a_dom_build_reaches_no_native_bridge_for_the_document_picker() {
    let root = package(
        "document-picker",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/Attach.bloom",
                "public func attach() async throws -> Int {\n  let picked = try await DocumentPicker.pick([.pdf])\n  for file in picked { file.release() }\n  return picked.count\n}\n",
/// `Pasteboard` compiled for the DOM reaches no TurboModule bridge (its interface is
/// PasteboardNative.bloom, which only the native sidecar calls); the web's sidecar names none.
#[test]
fn a_dom_build_reaches_no_native_bridge_for_the_pasteboard() {
    let root = package(
        "pasteboard",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/Copy.bloom",
                "public func copy(_ text: String) async -> String? {\n  await Pasteboard.general.setString(text)\n  return await Pasteboard.general.string()\n}\n",
            ),
        ],
    );
    bloom_lang::stdlib::ensure(&root);
    let std = "./.bloom/std/Bloom/Documents.bloom";
    let web = build(&root, std, &dom());
    assert!(web.diagnostics.is_empty(), "{:?}", web.diagnostics);
    assert!(!web.code.contains("NativeBloomDocumentsBridge"), "{}", web.code);
    // The native sidecar (React Native's build) reaches it; the web's, which the DOM build takes,
    // does not.
    let dir = root.join(".bloom/std/Bloom");
    let native = std::fs::read_to_string(dir.join("document-picker.ts")).unwrap();
    assert!(native.contains("./NativeBloomDocumentsBridge"), "{native}");
    let web_sidecar = std::fs::read_to_string(dir.join("document-picker.web.ts")).unwrap();
    assert!(!web_sidecar.contains("NativeBloom"), "{web_sidecar}");
    let app = build(&root, "Sources/Settings/Attach.bloom", &dom());
    let web = build(&root, "./.bloom/std/Bloom/Pasteboard.bloom", &dom());
    assert!(web.diagnostics.is_empty(), "{:?}", web.diagnostics);
    assert!(!web.code.contains("NativeBloom"), "{}", web.code);
    let dir = root.join(".bloom/std/Bloom");
    let native = std::fs::read_to_string(dir.join("system-clipboard.ts")).unwrap();
    assert!(native.contains("./NativeBloomPasteboardBridge"), "{native}");
    let web_sidecar = std::fs::read_to_string(dir.join("system-clipboard.web.ts")).unwrap();
    assert!(!web_sidecar.contains("NativeBloom"), "{web_sidecar}");
    let app = build(&root, "Sources/Settings/Copy.bloom", &dom());
    assert!(app.diagnostics.is_empty(), "{:?}", app.diagnostics);
}
