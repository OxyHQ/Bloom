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
    // The runtime is the language's published entry (the DOM build bundles the compiler's copy).
    assert!(js.contains("from \"@oxy.so/bloom-language/dom\";"), "{js}");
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
    // `.controlSize` is for what is inside: a spinner holds nothing, and does not take its own.
    assert!(js.contains("$switch(() => (isSaving()) ? 0 : 1, [() => Loading()])"), "{js}");
}

/// The bench's environment screen (spec §7.4).
fn environment(test: &str) -> String {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/Environment.bloom");
    let root = package(test, &[("Package.bloom", MANIFEST), ("Sources/Settings/Environment.bloom", source)]);
    let out = build(&root, "Sources/Settings/Environment.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    out.code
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

/// `.sticky` on a view (not only a shell's panel): the runtime's `m$sticky`, its edge as written.
#[test]
fn a_view_is_sticky_at_its_edge() {
    let root = package(
        "sticky",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/Bar.bloom",
                "public struct Bar: View {\n  var body: some View {\n    VStack {\n      Text(\"Top\").sticky()\n      Text(\"Bottom\").sticky(.bottom)\n    }\n  }\n}\n",
            ),
        ],
    );
    let out = build(&root, "Sources/Settings/Bar.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$sticky(Text(\"Top\"))"), "{}", out.code);
    assert!(out.code.contains("m$sticky(Text(\"Bottom\"), \"bottom\")"), "{}", out.code);
}

/// `.zIndex`: a level of Bloom's scale by its name, or a number.
#[test]
fn a_view_stacks_at_its_z_index() {
    let root = package(
        "z_index",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/Over.bloom",
                "public struct Over: View {\n  var body: some View {\n    ZStack {\n      Text(\"Raised\").zIndex(.floating)\n      Text(\"Under\").zIndex(\"-1\")\n    }\n  }\n}\n",
            ),
        ],
    );
    let out = build(&root, "Sources/Settings/Over.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$zIndex(Text(\"Raised\"), \"floating\")"), "{}", out.code);
    assert!(out.code.contains("m$zIndex(Text(\"Under\"), "), "{}", out.code);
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

#[test]
fn ts_hooks_run_in_the_host_and_ts_components_through_it() {
    let root = package(
        "hooks",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/store.ts",
                "export function useCount(step: number): { count: number; label: string } { return { count: step, label: '' }; }\nexport function Badge(props: { title: string; children?: unknown }): null { return null; }\n",
            ),
            (
                "Sources/Settings/Counter.bloom",
                r#"import { Badge, useCount } from "./store"

public struct Counter: View {
  let step: Int
  let { count, label } = useCount(step)
  let doubled = count * 2
  @State private var open = false

  var body: some View {
    VStack {
      Text("\(doubled) \(label)")
      Badge(title: open ? "open" : "closed") { Text("inside") }
    }
  }
}
"#,
            ),
        ],
    );
    let options = Options { allow_ts_imports: true, react_exports: true, ..dom() };
    let out = build(&root, "Sources/Settings/Counter.bloom", &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // The hooks run in the host, with the props and the lets before them; the view reads them.
    assert!(js.contains("export function Counter$hooks(props: Omit<CounterProps, \"$hooks\">) {"), "{js}");
    assert!(js.contains("const { step } = props;"), "{js}");
    assert!(js.contains("const { count, label } = useCount(step);"), "{js}");
    assert!(js.contains("return { count, label };"), "{js}");
    assert!(js.contains("Counter.$hooks = Counter$hooks;"), "{js}");
    assert!(js.contains("const doubled = $derive(() => props.$hooks!().count * 2);"), "{js}");
    // A TS component through the host, its props read again, its children a DOM slot.
    assert!(js.contains("$react(Badge, () => ({ title: open() ? \"open\" : \"closed\", children: $slot(() => Text(\"inside\")) }))"), "{js}");
}

/// A TS component's text children (`Label(tone: …) { "…" }`, VideoFeedTabs' `Text`): the slot's
/// value as React takes it, a string, read with the other props.
#[test]
fn a_ts_components_text_children_are_its_string_prop() {
    let root = package(
        "text-children",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/label.ts",
                "export function Label(props: { tone: string; children?: string }): null { return null; }\n",
            ),
            (
                "Sources/Settings/Tabs.bloom",
                r#"import { Label } from "./label"

public struct Tabs: View {
  @State private var on = false

  var body: some View {
    VStack {
      Label(tone: "plain") {
        on ? "on" : "off"
      }
    }
  }
}
"#,
            ),
        ],
    );
    let options = Options { allow_ts_imports: true, react_exports: true, ..dom() };
    let out = build(&root, "Sources/Settings/Tabs.bloom", &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(
        js.contains("$react(Label, () => ({ tone: \"plain\", children: on() ? \"on\" : \"off\" }))"),
        "{js}"
    );
    assert!(!js.contains("$slot"), "{js}");
}

#[test]
fn mention_batch_ones_controls_draw() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/DeckSettings.bloom");
    let root =
        package("deck", &[("Package.bloom", MANIFEST), ("Sources/Settings/DeckSettings.bloom", source)]);
    let out = build(&root, "Sources/Settings/DeckSettings.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    // A glyph is the DOM's own table's, never Bloom's React component.
    assert!(
        out.code.contains("import { RiArrowRightLine } from \"@oxy.so/bloom-language/dom/glyphs\";"),
        "{}",
        out.code
    );
    for node in [
        "SettingsSection(",
        "SettingsSelect(",
        "Admonition(",
        "Checkbox(",
        "m$liveRegion(",
        "Icon(RiArrowRightLine)",
    ] {
        assert!(out.code.contains(node), "{node}: {}", out.code);
    }
}

/// Mention batch 1's DeckAddPanel: a Dialog presented by a binding, with its header, label and
/// frame, over a select and a button. Its own modifiers are the node's (`m$presented`, …).
#[test]
fn deck_add_panels_dialog_draws() {
    let root = package(
        "dialog",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/AddPanel.bloom",
                r#"private let SOURCES = ["explore", "following"]

public struct AddPanel: View {
  @State private var open = false
  @State private var source = "explore"

  var body: some View {
    Group {
      Button(Icon(.insertColumnRight))
        .shape(.circle)
        .style(.outline)
        .tint(.neutral)
        .label("Add panel")
        .onPress { open = true }
      Dialog(
        VStack {
          SettingsSelect("Source", $source, SOURCES.map { value in ({ value: value, label: value }) })
          Button(Text("Add")).onPress { open = false }
        }
          .padding(.all, .xl)
          .spacing(.xl),
      )
      .label("Add panel")
      .header({ title: "Add panel" })
      .frame(maxWidth: "480")
      .dismissOnBackdrop(true)
      .presented(Binding(get: open, set: { _ in open = false }))
    }
  }
}
"#,
            ),
        ],
    );
    let out = build(&root, "Sources/Settings/AddPanel.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("m$presented(m$dismissOnBackdrop(m$frame(m$header(m$label(Dialog("), "{js}");
    assert!(js.contains("{ title: \"Add panel\" }"), "{js}");
    assert!(js.contains("[$r(() => open()), (_: boolean) => {"), "{js}");
    assert!(!js.contains("\"react"), "{js}");
}

/// Inside a React app (`react_exports`, the Metro adapter's per-module renderer): each exported
/// view is exported as a React component over its DOM function, so the module's TS importers do
/// not change, and a view of another module is called through `$dom`.
#[test]
fn inside_a_react_app_a_view_is_exported_as_a_react_component() {
    let root = package(
        "react-exports",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/Card.bloom",
                r#"public struct Card: View {
  let title: String

  var body: some View {
    Text(title)
  }
}
"#,
            ),
            (
                "Sources/Settings/Page.bloom",
                r#"struct Line: View {
  let text: String

  var body: some View {
    Text(text)
  }
}

public struct Page: View {
  @State private var count = 0

  var body: some View {
    VStack {
      Card(title: "Count \(count)")
      Line(text: "local")
      Button("Add") { count += 1 }
    }
  }
}
"#,
            ),
        ],
    );
    let options = Options { react_exports: true, ..dom() };
    let out = build(&root, "Sources/Settings/Page.bloom", &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    if std::env::var_os("BLOOM_DOM_PRINT").is_some() {
        println!("{js}");
    }
    assert!(js.contains("import { $reactView } from \"@oxy.so/bloom-language/dom/react\";"), "{js}");
    // The function stays the module's; what it exports is the React component and `Page$dom`.
    assert!(js.contains("\nfunction Page("), "{js}");
    assert!(js.contains("const Page$react = $reactView(Page);"), "{js}");
    assert!(js.contains("export { Page$react as Page, Page as Page$dom };"), "{js}");
    // Another module's view through `$dom`; the module's own view called as it is.
    assert!(js.contains("$dom(Card)({"), "{js}");
    assert!(js.contains("Line({"), "{js}");
    assert!(!js.contains("$dom(Line)"), "{js}");
    // An internal view is exported for the module's other files, so it is wrapped too.
    assert!(js.contains("export { Line$react as Line, Line as Line$dom };"), "{js}");
    // Without the option the module is the DOM build's, unchanged.
    let plain = build(&root, "Sources/Settings/Page.bloom", &dom()).code;
    assert!(plain.contains("export function Page(") && !plain.contains("$reactView"), "{plain}");
}

#[test]
fn environment_values_are_set_around_what_a_chain_holds() {
    let js = environment("environment_values_are_set_around_what_a_chain_holds");
    // An app's key is the DOM runtime's, not the React package's.
    assert!(js.contains("export const density = (defineEnvironment(\"density\", \"regular\")"), "{js}");
    assert!(!js.contains("from \"@oxy.so/bloom-language\""), "{js}");
    // `@Environment` reads a getter: its key under another name where the member shadows it.
    assert!(js.contains("const $env_density = density;"), "{js}");
    assert!(js.contains("const density = $env($env_density);"), "{js}");
    assert!(js.contains("const disabled = $env(environmentValues.disabled);"), "{js}");
    assert!(js.contains("Density ${density()}"), "{js}");
    // The entries, in chain order, a reactive one a getter.
    assert!(js.contains("[[density, $r(() => compact() ? \"compact\" : \"comfortable\")]] as const"), "{js}");
    assert!(js.contains("[[environmentValues.controlSize, \"sm\"]] as const"), "{js}");
    assert!(js.contains("[[environmentValues.buttonStyle, \"subtle\"]] as const"), "{js}");
    // What the stack holds is built under them; the stack is built outside, and keeps its own
    // `.disabled`.
    assert!(js.contains("VStack(...$provide($t0, () => [DensityLabel()] as const))"), "{js}");
    assert!(js.contains("[[environmentValues.disabled, $r(() => locked())]] as const"), "{js}");
    assert!(js.contains("\"sm\"), $r(() => locked()))"), "{js}");
    // `.environment`, `.controlSize` and `.buttonStyle` leave nothing in place.
    assert!(!js.contains("m$environment") && !js.contains("m$controlSize") && !js.contains("m$buttonStyle"));
}

#[test]
fn a_control_keeps_its_own_disabled_from_what_it_holds() {
    let source = r#"public struct Row: View {
  @State private var off = true
  var body: some View {
    VStack {
      Button { Text("In a control") }.disabled(off)
      ZStack { Button("Over") {} }.disabled(off)
      Row2().disabled(off)
    }
  }
}

struct Row2: View {
  var body: some View {
    Text("A view")
  }
}
"#;
    let root = package("keeps", &[("Package.bloom", MANIFEST), ("Sources/Settings/Row.bloom", source)]);
    let out = build(&root, "Sources/Settings/Row.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // A button and a ZStack take `disabled` themselves and hand it to nothing inside.
    assert!(js.contains("m$disabled(Button(Text(\"In a control\")), $r(() => off()))"), "{js}");
    assert!(js.contains("m$disabled(ZStack(m$onPress(Button(Text(\"Over\")), "), "{js}");
    // A view hands it down: everything it draws is built under it.
    assert!(js.contains("m$disabled($provide($t0, () => Row2()), $r(() => off()))"), "{js}");
}

#[test]
fn every_slot_of_a_chain_is_built_under_its_values() {
    let source = r#"public let density = EnvironmentKey("density", default: "regular")

struct Label: View {
  @Environment(\.density) private var density
  var body: some View {
    Text(density)
  }
}

public struct Review: View {
  @State private var show = true
  var body: some View {
    let label = Label()
    VStack {
      VStack([Button("Save") {}]).disabled()
      VStack(show ? Label() : nil).environment(density, "compact")
      (ZStack { Button("Over") {} }).disabled()
      VStack { label }.environment(density, "comfortable")
    }
  }
}
"#;
    let root = package("slots", &[("Package.bloom", MANIFEST), ("Sources/Settings/Review.bloom", source)]);
    let out = build(&root, "Sources/Settings/Review.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // A list of views, and an optional one, are what the stack holds.
    assert!(js.contains("VStack(...$provide($t0, () => [m$onPress(Button(Text(\"Save\")), "), "{js}");
    assert!(js.contains("VStack($provide($t1, () => $r(() => show() ? Label() : undefined)))"), "{js}");
    // Parentheses are transparent: a ZStack keeps its `disabled`.
    assert!(js.contains("m$disabled(ZStack(m$onPress(Button(Text(\"Over\")), "), "{js}");
    // A view bound to a name is built where it is placed, under the values there.
    assert!(js.contains("const label = () => Label();"), "{js}");
    assert!(js.contains("VStack(...$provide($t2, () => [label()] as const))"), "{js}");
}

/// A TS component given a view that may be nothing (`View?`, the optional-view fixture's
/// `header: content`): `null` to React, else a slot holding the node, never a raw DOM element.
#[test]
fn an_optional_view_given_to_a_ts_component_is_null_or_a_slot() {
    let root = package(
        "optional-view",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/rows.ts",
                "export function Rows(props: { header?: unknown }): null { return null; }\n",
            ),
            (
                "Sources/Settings/Profile.bloom",
                r#"import { Rows } from "./rows"

public struct Profile: View {
  var content: View? = none
  @State private var on = false

  var body: some View {
    VStack {
      Rows(header: content)
      Rows(header: on ? Text("a") : none)
    }
  }
}
"#,
            ),
        ],
    );
    let options = Options { allow_ts_imports: true, react_exports: true, ..dom() };
    let out = build(&root, "Sources/Settings/Profile.bloom", &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(
        js.contains("$react(Rows, () => ({ header: $optionalSlot(() => (props.content ?? undefined)) }))"),
        "{js}"
    );
    assert!(
        js.contains("$react(Rows, () => ({ header: $optionalSlot(() => on() ? Text(\"a\") : undefined) }))"),
        "{js}"
    );
}

/// A page without React (`bloom build web --renderer dom`, no `react_exports`) has no host to draw
/// a TS component or run a TS hook: each is B0961 at compile time, never a throw at mount.
#[test]
fn a_page_without_react_rejects_ts_components_and_hooks() {
    let root = package(
        "standalone-ts",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/store.ts",
                "export function useCount(step: number): { count: number } { return { count: step }; }\nexport function Badge(props: { title: string }): null { return null; }\n",
            ),
            (
                "Sources/Settings/Counter.bloom",
                r#"import { Badge, useCount } from "./store"

public struct Counter: View {
  let { count } = useCount(1)

  var body: some View {
    VStack {
      Text("\(count)")
      Badge(title: "plain")
    }
  }
}
"#,
            ),
        ],
    );
    let options = Options { allow_ts_imports: true, ..dom() };
    let out = build(&root, "Sources/Settings/Counter.bloom", &options);
    let found: Vec<(&str, &str)> = out.diagnostics.iter().map(|d| (d.code, d.message.as_str())).collect();
    assert_eq!(found.len(), 2, "{found:#?}");
    assert!(found.iter().all(|(code, _)| *code == "B0961"), "{found:#?}");
    assert!(found.iter().any(|(_, m)| m.contains("a TS hook on a page without React")), "{found:#?}");
    assert!(
        found.iter().any(|(_, m)| m.contains("a TS component (`Badge`) on a page without React")),
        "{found:#?}"
    );
}

/// A view of the same file with TS hooks, drawn by another: through the React host, which runs its
/// hooks (`$hooked`), never a direct call that would read a `$hooks` it was not given.
#[test]
fn a_view_with_ts_hooks_drawn_by_another_goes_through_the_host() {
    let root = package(
        "nested-hooks",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/store.ts",
                "export function useCount(step: number): { count: number } { return { count: step }; }\n",
            ),
            (
                "Sources/Settings/Panel.bloom",
                r#"import { useCount } from "./store"

struct Count: View {
  let step: Int
  let { count } = useCount(step)

  var body: some View {
    Text("\(count)")
  }
}

struct Plain: View {
  var body: some View {
    Text("plain")
  }
}

public struct Panel: View {
  @State private var step = 1

  var body: some View {
    VStack {
      Count(step: step)
      Plain()
    }
  }
}
"#,
            ),
        ],
    );
    let options = Options { allow_ts_imports: true, react_exports: true, ..dom() };
    let out = build(&root, "Sources/Settings/Panel.bloom", &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("$hooked(Count, { get step() {"), "{js}");
    assert!(js.contains("Plain()"), "{js}");
    assert!(!js.contains("$hooked(Plain"), "{js}");
}

/// `@Observable` on the DOM (the `surface_models` fixture): the model extends the DOM runtime's
/// `Observable` (the one class the React path re-exports), and a view reads it through
/// `$observed` with the fields it reads, a state's model and a prop's alike.
#[test]
fn observable_models_are_observed_for_the_fields_a_view_reads() {
    let source = include_str!("fixtures/emit/surface_models.bloom");
    let root = package("observable", &[("Package.bloom", MANIFEST), ("Sources/Settings/Feed.bloom", source)]);
    let out = build(&root, "Sources/Settings/Feed.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("export class FeedModel extends Observable {"), "{js}");
    assert!(
        js.contains("Observable, Text, VStack, m$onPress } from \"@oxy.so/bloom-language/dom\";"),
        "{js}"
    );
    assert!(!js.contains("useObserved"), "{js}");
    // A state's model: observed through its getter, every read through the observation.
    assert!(
        js.contains(
            "const model$observed = $observed(() => model(), [\"isLoading\", \"posts\", \"source\"]);"
        ),
        "{js}"
    );
    assert!(js.contains("Text($r(() => `${model$observed().posts.length} posts`))"), "{js}");
    // A prop's model, and a write through `$set`.
    assert!(
        js.contains("const model$observed = $observed(() => props.model, [\"filter\", \"posts\"]);"),
        "{js}"
    );
    assert!(js.contains("model$observed().$set(\"filter\", \"\");"), "{js}");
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
    assert!(app.diagnostics.is_empty(), "{:?}", app.diagnostics);
}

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

/// `@Environment(\.openURL)` (#1155): the runtime's action, a function and not a getter, so a press
/// calls it as SwiftUI's `OpenURLAction` is called (`openURL(url)`, `openURL(url) { accepted in }`).
#[test]
fn open_url_is_the_runtimes_action() {
    let source = include_str!("../../../test/packages/format-app/Sources/App/Links.bloom");
    let root = package("open-url", &[("Package.bloom", MANIFEST), ("Sources/Settings/Links.bloom", source)]);
    let out = build(&root, "Sources/Settings/Links.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("const openURL = openURLAction;"), "{js}");
    assert!(!js.contains("$env(environmentValues.openURL)"), "{js}");
    assert!(
        js.contains("import { $r, $signal, Button, Text, m$onPress, openURLAction } from \"@oxy.so/bloom-language/dom\";"),
        "{js}"
    );
    assert!(js.contains("openURL($t0);"), "{js}");
    assert!(js.contains("openURL($t1, (accepted: boolean) => {\nsetFailed(!accepted);"), "{js}");
}

/// `@Environment(\.safeAreaInsets)` and `\.contentInsets` (`insets.ts`): the runtime's getters of
/// `EdgeInsets`, read `x().side` where the body places them, never the environment's `$env`.
#[test]
fn safe_area_and_content_insets_are_the_runtimes_getters() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/Insets.bloom");
    let root = package("insets", &[("Package.bloom", MANIFEST), ("Sources/Settings/Insets.bloom", source)]);
    let out = build(&root, "Sources/Settings/Insets.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("const safeArea = safeAreaInsets();"), "{js}");
    assert!(js.contains("const content = contentInsets();"), "{js}");
    assert!(js.contains("${safeArea().top}"), "{js}");
    assert!(js.contains("${(content().bottom satisfies number) + 8.0}"), "{js}");
    assert!(!js.contains("$env("), "{js}");
    assert!(!js.contains("\"react"), "{js}");

    // A longer key path that starts with one never binds the whole insets (the checker refuses
    // it today, B0212; the emitter takes only the one-name path either way).
    let longer = "public struct Top: View {\n  @Environment(\\.safeAreaInsets.top) private var top\n  var body: some View {\n    Text(\"\\(top)\")\n  }\n}\n";
    let root =
        package("insets-longer", &[("Package.bloom", MANIFEST), ("Sources/Settings/Top.bloom", longer)]);
    let out = build(&root, "Sources/Settings/Top.bloom", &dom());
    assert!(!out.code.contains("safeAreaInsets()"), "{}", out.code);
    assert!(out.diagnostics.iter().any(|d| d.code == "B0212"), "{:#?}", out.diagnostics);
}

/// A menu (`menu.ts`): the bench's Menus screen, its rows and their own modifiers, the section's
/// selection a binding, its glyphs the DOM's own; and what the runtime does not draw yet named.
#[test]
fn a_menu_draws_its_rows() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/Menus.bloom");
    let root = package("menu", &[("Package.bloom", MANIFEST), ("Sources/Settings/Menus.bloom", source)]);
    let out = build(&root, "Sources/Settings/Menus.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("Menu(m$label(m$style(Button(Text(\"More\")), \"subtle\"), \"More\"), "), "{js}");
    assert!(js.contains("m$onPress(m$icon(Item(\"Copy link\"), linkGlyph), () => {"), "{js}");
    assert!(js.contains("m$checked(Item(\"Pinned\"), $r(() => pinned()))"), "{js}");
    assert!(js.contains("m$selection(m$title(Section(m$tag(Item(\"Best\"), \"best\"), "), "{js}");
    assert!(js.contains("\"Sort by\"), [sort, setSort] as const)"), "{js}");
    assert!(js.contains("m$keepOpen(Item(\"Keep open\"))"), "{js}");
    // A `Glyph` value in a DOM module is the DOM's glyph (its path), not Bloom's React icon.
    assert!(js.contains("from \"@oxy.so/bloom-language/dom/glyphs\";"), "{js}");
    assert!(!js.contains("@oxy.so/bloom/icons") && !js.contains("\"react"), "{js}");

    let root = package(
        "menu_unsupported",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/More.bloom",
                r#"public struct More: View {
  var body: some View {
    Menu(Text("More")) {
      Submenu("Share") {
        Item("Copy link")
      }
    }
  }
}
"#,
            ),
        ],
    );
    let out = build(&root, "Sources/Settings/More.bloom", &dom());
    let codes: Vec<&str> = out.diagnostics.iter().map(|d| d.code).collect();
    assert_eq!(codes, ["B0960"], "{:#?}", out.diagnostics);
    assert!(out.diagnostics[0].message.contains("`Submenu`"), "{}", out.diagnostics[0].message);
}

/// `if let` in a body (the bench's Unwrapped screen): each unwrapped value a computation made
/// before the branch, a later clause's read only once the clauses before it hold, the name read
/// `$t()!` where the arm uses it; the arm is chosen by the tests alone.
#[test]
fn if_let_unwraps_into_a_getter_the_arm_reads() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/Unwrapped.bloom");
    let root =
        package("unwrapped", &[("Package.bloom", MANIFEST), ("Sources/Settings/Unwrapped.bloom", source)]);
    let out = build(&root, "Sources/Settings/Unwrapped.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("const $t0 = $derive(() => names());"), "{js}");
    assert!(js.contains("$switch(() => (($t0() != null) && ($t0()!.length > 0)) ? 0 : "), "{js}");
    assert!(js.contains("Text($r(() => `${$t0()!.length} names`))"), "{js}");
    assert!(js.contains("$each(() => $t0()!,"), "{js}");
    // `if let note`: the shorthand, its own computation.
    assert!(js.contains("$derive(() => note())"), "{js}");
    assert!(!js.contains("\"react"), "{js}");
}

/// `c ? Text("a") : Text("b")` as a child is the branch `if c { … } else { … }` is: switched when
/// `c` changes (the bench's Unwrapped screen, whose gate presses it both ways), a constant test
/// chosen once. A ternary of glyphs given to `Icon` stays the node's value.
#[test]
fn a_ternary_of_views_is_a_branch() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/Unwrapped.bloom");
    let root =
        package("ternary", &[("Package.bloom", MANIFEST), ("Sources/Settings/Unwrapped.bloom", source)]);
    let out = build(&root, "Sources/Settings/Unwrapped.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(
        js.contains("$switch(() => (note() == null) ? 0 : 1, [() => m$testID(m$foreground(Text(\"No note\"), \"muted\"), \"noted\"), () => m$testID(Text(\"Has a note\"), \"noted\")])"),
        "{js}"
    );
    let source = r#"
public struct Fixed: View {
  let wide = true
  @State private var on = false

  var body: some View {
    VStack {
      wide ? Text("wide") : Text("narrow")
      Icon(on ? .volumeMute : .volumeUp)
    }
  }
}
"#;
    let root =
        package("ternary-fixed", &[("Package.bloom", MANIFEST), ("Sources/Settings/Fixed.bloom", source)]);
    let out = build(&root, "Sources/Settings/Fixed.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("$switch((wide) ? 0 : 1, [() => Text(\"wide\"), () => Text(\"narrow\")])"), "{js}");
    assert!(js.contains("Icon($r(() => on() ? RiVolumeMuteLine : RiVolumeUpLine))"), "{js}");
    // Where Bloom's TS types resolve, a glyph component is typed as a view; a ternary of two is
    // still no branch (its arms name components).
    let glyph = |name: &str| {
        format!(
            "export declare const {name}: import(\"react\").ForwardRefExoticComponent<{{ size?: number }}>;\n"
        )
    };
    let (mute, up) = (glyph("RiVolumeMuteLine"), glyph("RiVolumeUpLine"));
    let bloom =
        r#"{ "name": "@oxy.so/bloom", "exports": { "./icons/Ri*": { "types": "./icons/Ri*.d.ts" } } }"#;
    let root = package(
        "ternary-glyph-typed",
        &[
            ("Package.bloom", MANIFEST),
            ("Sources/Settings/Fixed.bloom", source),
            ("node_modules/@oxy.so/bloom/package.json", bloom),
            ("node_modules/@oxy.so/bloom/icons/RiVolumeMuteLine.d.ts", mute.as_str()),
            ("node_modules/@oxy.so/bloom/icons/RiVolumeUpLine.d.ts", up.as_str()),
        ],
    );
    let out = build(&root, "Sources/Settings/Fixed.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("Icon(on() ? RiVolumeMuteLine : RiVolumeUpLine)"), "{}", out.code);
}

/// Bloom's `EdgeScrim` (the bench's Scrims screen): its edge a token, its colour the node's own
/// `.color`, its height a named Double through `.frame(height:)`.
#[test]
fn an_edge_scrim_is_the_runtimes_node() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/Scrims.bloom");
    let root = package("scrims", &[("Package.bloom", MANIFEST), ("Sources/Settings/Scrims.bloom", source)]);
    let out = build(&root, "Sources/Settings/Scrims.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("m$frame(EdgeScrim(\"bottom\"), { height: scrimHeight })"), "{js}");
    assert!(
        js.contains("m$frame(m$color(EdgeScrim(\"top\"), \"foreground\"), { height: scrimHeight })"),
        "{js}"
    );
    assert!(js.contains("m$color(EdgeScrim(\"bottom\"), \"error/60\")"), "{js}");
    assert!(!js.contains("\"react"), "{js}");
}

/// `Icon(on ? .volumeMute : .volumeUp)`: the glyph is a getter the node binds, so a press that
/// changes `on` draws the other glyph. Where Bloom's TS types resolve (a package with Bloom in its
/// `node_modules`), a glyph component's type is a component's, a view's; it is still the node's
/// value, not a child drawn once.
#[test]
fn an_icons_glyph_follows_its_state_where_blooms_types_resolve() {
    let source = r#"
public struct Mute: View {
  @State private var muted = false

  var body: some View {
    VStack {
      Icon(muted ? .volumeMute : .volumeUp)
      Icon(.volumeUp)
      Button("Toggle") { muted = !muted }
    }
  }
}
"#;
    let glyph = |name: &str| {
        format!(
            "export declare const {name}: import(\"react\").ForwardRefExoticComponent<{{ size?: number }} & import(\"react\").RefAttributes<unknown>>;\n"
        )
    };
    let (mute, up) = (glyph("RiVolumeMuteLine"), glyph("RiVolumeUpLine"));
    let bloom =
        r#"{ "name": "@oxy.so/bloom", "exports": { "./icons/Ri*": { "types": "./icons/Ri*.d.ts" } } }"#;
    for (name, typed) in [("icon-glyph-bare", false), ("icon-glyph-typed", true)] {
        let mut files = vec![("Package.bloom", MANIFEST), ("Sources/Settings/Mute.bloom", source)];
        if typed {
            files.extend([
                ("node_modules/@oxy.so/bloom/package.json", bloom),
                ("node_modules/@oxy.so/bloom/icons/RiVolumeMuteLine.d.ts", mute.as_str()),
                ("node_modules/@oxy.so/bloom/icons/RiVolumeUpLine.d.ts", up.as_str()),
            ]);
        }
        let root = package(name, &files);
        let out = build(&root, "Sources/Settings/Mute.bloom", &dom());
        assert!(out.diagnostics.is_empty(), "{name}: {:#?}", out.diagnostics);
        let js = out.code;
        assert!(js.contains("Icon($r(() => muted() ? RiVolumeMuteLine : RiVolumeUpLine))"), "{name}: {js}");
        assert!(js.contains("Icon(RiVolumeUpLine)"), "{name}: {js}");
        assert!(js.contains("from \"@oxy.so/bloom-language/dom/glyphs\""), "{name}: {js}");
    }
}

/// `if case` in a body stays B0960, naming it.
#[test]
fn if_case_in_a_body_is_named() {
    let source = "public enum Load { case idle\n case ready(Int) }\n\npublic struct Shown: View {\n  @State private var load: Load = .idle\n  var body: some View {\n    if case .ready(let n) = load { Text(\"\\(n)\") }\n  }\n}\n";
    let root = package("if-case", &[("Package.bloom", MANIFEST), ("Sources/Settings/Shown.bloom", source)]);
    let out = build(&root, "Sources/Settings/Shown.bloom", &dom());
    assert!(
        out.diagnostics.iter().any(|d| d.code == "B0960" && d.message.contains("`if case`")),
        "{:#?}",
        out.diagnostics
    );
}

/// A dialog's declarative chrome (`DialogContent`): the bench's Confirm screen, its `.title`,
/// `.message` and `.buttons` lowered to the runtime's own modifiers, each action an object.
#[test]
fn a_dialogs_title_message_and_buttons_draw() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/Confirm.bloom");
    let root = package("confirm", &[("Package.bloom", MANIFEST), ("Sources/Settings/Confirm.bloom", source)]);
    let out = build(&root, "Sources/Settings/Confirm.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("m$buttons(m$message(m$title(Dialog("), "{js}");
    assert!(js.contains("\"Delete this draft?\"), \"This can't be undone.\"), ["), "{js}");
    assert!(js.contains("label: \"Delete\", color: \"destructive\", onPress: () => {"), "{js}");
    assert!(js.contains("shouldCloseOnPress: false"), "{js}");
    assert!(!js.contains("\"react"), "{js}");
}

/// `navigate(…)` on the DOM: a press that goes to the place in this tab (the runtime's
/// `$navigate`), its place read when it is pressed; never the React router.
#[test]
fn navigate_is_a_document_navigation() {
    let source = r#"
public struct Nav: View {
  @State private var tag = "eurovision"

  var body: some View {
    VStack {
      Text("Open eurovision").onPress(navigate("/t/eurovision"))
      Text("Open the tag").onPress(navigate("/t/[tag]", ["tag": tag]))
    }
  }
}
"#;
    let root = package("navigate", &[("Package.bloom", MANIFEST), ("Sources/Settings/Nav.bloom", source)]);
    let out = build(&root, "Sources/Settings/Nav.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(!js.contains("bloom-language/router"), "{js}");
    assert!(!js.contains("expo-router"), "{js}");
    assert!(
        js.contains("m$onPress(Text(\"Open eurovision\"), $navigate(() => [\"/t/eurovision\"] as const))"),
        "{js}"
    );
    // Not a reactive value: the place is read when it is pressed.
    assert!(js.contains("m$onPress(Text(\"Open the tag\"), $navigate(() => [\"/t/[tag]\", "), "{js}");
    assert!(js.contains("$navigate"), "{js}");
}

/// A struct's `var` is a mutable TS property on the DOM too, as on React's TS
/// (`fixtures/emit/struct_var_fields`): a `let` stays `readonly`, and a list Bloom gives a `var`
/// list is cast (`readonly T[]` is not a `T[]`).
#[test]
fn a_structs_var_fields_are_mutable_properties() {
    let source = include_str!("fixtures/emit/struct_var_fields.bloom");
    let root =
        package("var-fields", &[("Package.bloom", MANIFEST), ("Sources/Settings/Draft.bloom", source)]);
    let out = build(&root, "Sources/Settings/Draft.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("  readonly id: string;\n  title: string;\n  tags: string[];\n"), "{js}");
    assert!(js.contains("  counts: Record<string, number>;\n  mentions?: string[] | undefined;\n"), "{js}");
    assert!(js.contains("  readonly frozen: readonly string[];\n"), "{js}");
    assert!(js.contains("tags: (tags as string[])"), "{js}");
}

/// Avatar groups (the bench's AvatarGroups screen): `AvatarGroup` is the runtime's node, its
/// layout, overflow, ring and initials its own modifiers, and `.spacing` its row gap.
#[test]
fn avatar_groups_are_the_runtimes_nodes() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/AvatarGroups.bloom");
    let root = package(
        "avatar-groups",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/AvatarGroups.bloom", source)],
    );
    let out = build(&root, "Sources/Settings/AvatarGroups.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("m$layout(AvatarGroup(people), \"cluster\")"), "{js}");
    assert!(js.contains("m$spacing(m$layout(AvatarGroup(people), \"row\"), \"xs\")"), "{js}");
    assert!(js.contains("m$overflow(AvatarGroup(people), \"truncate\")"), "{js}");
    assert!(js.contains("m$ringColor(AvatarGroup(people), \"primary\")"), "{js}");
    assert!(!js.contains("\"react"), "{js}");
}

/// Sparklines (the bench's Sparklines screen): `Sparkline` is the runtime's node, `.tint` its tone,
/// `.filled` its own, and `.foreground(role)` its line's colour (its own handler, over the tone).
#[test]
fn sparklines_are_the_runtimes_nodes() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/Sparklines.bloom");
    let root =
        package("sparklines", &[("Package.bloom", MANIFEST), ("Sources/Settings/Sparklines.bloom", source)]);
    let out = build(&root, "Sources/Settings/Sparklines.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(
        js.contains("m$foreground(m$shape(Sparkline(rising, { width: sizes.space.trendW, height: sizes.space.trendH }), \"sharp\"), \"primary\")"),
        "{js}"
    );
    assert!(js.contains("m$foreground(m$tint(Sparkline(bumpy), \"positive\"), \"primary\")"), "{js}");
    assert!(js.contains("m$filled("), "{js}");
    assert!(!js.contains("\"react"), "{js}");
}

/// Text fields and searches (the bench's TextFields and Searches screens): `TextField`,
/// `SecureField` and `Search` are the runtime's nodes over their bindings, their own modifiers its
/// handlers, an action a closure, and an enum the spec's spelling.
#[test]
fn text_fields_and_searches_are_the_runtimes_nodes() {
    let fields = include_str!("../../../bench/noreact/app/Sources/Settings/TextFields.bloom");
    let searches = include_str!("../../../bench/noreact/app/Sources/Settings/Searches.bloom");
    let root = package(
        "inputs",
        &[
            ("Package.bloom", MANIFEST),
            ("Sources/Settings/TextFields.bloom", fields),
            ("Sources/Settings/Searches.bloom", searches),
        ],
    );
    let out = build(&root, "Sources/Settings/TextFields.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("TextField([name, setName] as const, \"Name\")"), "{js}");
    assert!(js.contains("m$revealable(SecureField([password, setPassword] as const, \"Password\"))"), "{js}");
    assert!(
        js.contains("m$keyboard(TextField([email, setEmail] as const, \"Email\"), \"email-address\")"),
        "{js}"
    );
    assert!(js.contains("\"current-password\""), "{js}");
    assert!(js.contains("m$onSubmit(m$submitLabel("), "{js}");
    assert!(!js.contains("\"react"), "{js}");
    let out = build(&root, "Sources/Settings/Searches.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("m$label(Search([query, setQuery] as const), \"Search Mention\")"), "{js}");
    assert!(js.contains("m$onClearText("), "{js}");
    assert!(!js.contains("\"react"), "{js}");
}

/// What a search does not draw on the DOM yet (its collapsing, its tokens) is an error naming it.
#[test]
fn a_collapsible_search_is_named_on_the_dom() {
    let source = "public struct Find: View {\n  @State private var q = \"\"\n  var body: some View {\n    Search($q).collapsible()\n  }\n}\n";
    let root = package("find", &[("Package.bloom", MANIFEST), ("Sources/Settings/Find.bloom", source)]);
    let out = build(&root, "Sources/Settings/Find.bloom", &dom());
    let codes: Vec<&str> = out.diagnostics.iter().map(|d| d.code).collect();
    assert_eq!(codes, ["B0960"], "{:#?}", out.diagnostics);
    assert!(out.diagnostics[0].message.contains("`.collapsible`"), "{}", out.diagnostics[0].message);
}

/// List rows (the bench's ListItems screen): `ListItem` is the runtime's node, its slots, density
/// and states its own modifiers, and `.onPress` its press target.
#[test]
fn list_items_are_the_runtimes_nodes() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/ListItems.bloom");
    let root =
        package("list-items", &[("Package.bloom", MANIFEST), ("Sources/Settings/ListItems.bloom", source)]);
    let out = build(&root, "Sources/Settings/ListItems.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(
        js.contains("m$supporting(ListItem(\"Notifications\"), \"Mentions, replies and new followers\")"),
        "{js}"
    );
    assert!(js.contains("m$prefix(m$supporting(ListItem(\"Ana Pérez\"), \"@ana\"), m$size(Avatar("), "{js}");
    assert!(js.contains("m$content(m$prefix(m$supporting(ListItem(\"Oxy\"), \"oxy\")"), "{js}");
    assert!(js.contains("m$supportingLines(m$supporting(ListItem(\"Two lines\")"), "{js}");
    assert!(js.contains("m$density(m$prefix(ListItem(\"Compact\")"), "{js}");
    assert!(js.contains("m$active(m$supporting(ListItem(\"Active\")"), "{js}");
    assert!(!js.contains("\"react"), "{js}");
}

/// What a list row does not draw on the DOM yet (swipes, row actions, selection) is an error naming it.
#[test]
fn a_swiped_list_item_is_named_on_the_dom() {
    let source = "public struct Rows: View {\n  var body: some View {\n    ListItem(\"Ana\").swipeEnabled(false)\n  }\n}\n";
    let root =
        package("swiped-rows", &[("Package.bloom", MANIFEST), ("Sources/Settings/Rows.bloom", source)]);
    let out = build(&root, "Sources/Settings/Rows.bloom", &dom());
    let codes: Vec<&str> = out.diagnostics.iter().map(|d| d.code).collect();
    assert_eq!(codes, ["B0960"], "{:#?}", out.diagnostics);
    assert!(out.diagnostics[0].message.contains("`.swipeEnabled`"), "{}", out.diagnostics[0].message);
}

/// Fields (the bench's Fields screen): `Field` is the runtime's node, holding its control, and its
/// description, error and required mark its own modifiers.
#[test]
fn fields_are_the_runtimes_nodes() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/Fields.bloom");
    let root = package("fields", &[("Package.bloom", MANIFEST), ("Sources/Settings/Fields.bloom", source)]);
    let out = build(&root, "Sources/Settings/Fields.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("m$description(m$error(Field(\"Email or username\", m$testID("), "{js}");
    assert!(
        js.contains("m$required(Field(\"Name\", TextField([name, setName] as const, \"Name\")))"),
        "{js}"
    );
    assert!(js.contains("m$disabled("), "{js}");
    assert!(!js.contains("\"react"), "{js}");
}

/// Trust badges (the bench's TrustBadges screen): `TrustBadge(score)` is the runtime's node, its
/// size its own, a score a state reads bound where it is drawn.
#[test]
fn trust_badges_are_the_runtimes_nodes() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/TrustBadges.bloom");
    let root = package(
        "trust-badges",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/TrustBadges.bloom", source)],
    );
    let out = build(&root, "Sources/Settings/TrustBadges.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("m$size(TrustBadge(100), \"lg\")"), "{js}");
    assert!(js.contains("m$label(TrustBadge($r(() => score())), \"Verified\")"), "{js}");
    assert!(js.contains("m$onPress(TrustBadge(60), "), "{js}");
    assert!(!js.contains("\"react"), "{js}");
}

/// Action bars (the bench's ActionBars screen): `ActionBar` and `Action` are the runtime's nodes,
/// a glyph of Bloom's social set is its table's (never the React component), and the trailing
/// group, the count format and a count a state reads are the bar's and the action's own.
#[test]
fn action_bars_are_the_runtimes_nodes() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/ActionBars.bloom");
    let root =
        package("action-bars", &[("Package.bloom", MANIFEST), ("Sources/Settings/ActionBars.bloom", source)]);
    let out = build(&root, "Sources/Settings/ActionBars.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("LikeIcon"), "{js}");
    assert!(!js.contains("@oxy.so/bloom/icons/"), "{js}");
    assert!(js.contains("m$count(Action(LikeIcon, \"Like\"), $r(() => likes()))"), "{js}");
    assert!(js.contains("m$count(Action(ReplyIcon, \"Reply\"), 7)"), "{js}");
    assert!(js.contains("m$trailing("), "{js}");
    assert!(js.contains("m$countFormat("), "{js}");
    assert!(js.contains("m$size(ActionBar("), "{js}");
    assert!(!js.contains("\"react"), "{js}");
}

/// An action's options (its pop, count roll, busy spinner, active glyph) are an error naming them.
#[test]
fn an_actions_options_are_named_on_the_dom() {
    let source = "public struct Bar: View {\n  var body: some View {\n    ActionBar {\n      Action(.like, \"Like\", [\"pop\": true])\n    }\n  }\n}\n";
    let root =
        package("action-options", &[("Package.bloom", MANIFEST), ("Sources/Settings/Bar.bloom", source)]);
    let out = build(&root, "Sources/Settings/Bar.bloom", &dom());
    let codes: Vec<&str> = out.diagnostics.iter().map(|d| d.code).collect();
    assert!(codes.contains(&"B0960"), "{:#?}", out.diagnostics);
    assert!(
        out.diagnostics.iter().any(|d| d.message.contains("`Action`'s options")),
        "{:#?}",
        out.diagnostics
    );
}

/// The post row's placement (the bench's Offsets screen): `.offset` takes its axes as an object
/// (a getter when a state moves it), `.alignment` is a ZStack's own and `.textAlign` a text's.
#[test]
fn offsets_and_alignments_are_the_runtimes_modifiers() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/Offsets.bloom");
    let root = package("offsets", &[("Package.bloom", MANIFEST), ("Sources/Settings/Offsets.bloom", source)]);
    let out = build(&root, "Sources/Settings/Offsets.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("{ x: HANG })"), "{js}");
    assert!(js.contains("{ x: SHIFT, y: BACK })"), "{js}");
    assert!(
        js.contains(
            "$r(() => ({ x: nudged() ? (\"lg\") : (\"none\"), y: nudged() ? (\"xs\") : (\"none\") }))"
        ),
        "{js}"
    );
    assert!(js.contains("\"bottom-trailing\")"), "{js}");
    assert!(js.contains("m$textAlign(m$weight("), "{js}");
    assert!(!js.contains("\"react"), "{js}");
}

/// Images (the bench's Images screen): `Image` is the runtime's node, its source and name its
/// arguments, `.contentFit` and `.aspectRatio` its own.
#[test]
fn images_are_the_runtimes_nodes() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/Images.bloom");
    let root = package("images", &[("Package.bloom", MANIFEST), ("Sources/Settings/Images.bloom", source)]);
    let out = build(&root, "Sources/Settings/Images.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(
        js.contains("m$aspectRatio(m$frame(m$contentFit(Image($r(() => wide() ? WIDE : TALL)), \"cover\")"),
        "{js}"
    );
    assert!(js.contains("m$contentFit(Image(TALL), \"contain\")"), "{js}");
    assert!(js.contains("Image(WIDE, \"A field of four colours\")"), "{js}");
    assert!(!js.contains("\"react"), "{js}");
}

/// What an image does not draw on the DOM yet (its tint, its cross-fade, its load and error
/// callbacks) is an error naming it.
#[test]
fn an_images_tint_is_named_on_the_dom() {
    let source = "public struct Tinted: View {\n  var body: some View {\n    Image(\"a.png\").tint(.primary)\n  }\n}\n";
    let root = package("tinted", &[("Package.bloom", MANIFEST), ("Sources/Settings/Tinted.bloom", source)]);
    let out = build(&root, "Sources/Settings/Tinted.bloom", &dom());
    let messages: Vec<&str> = out.diagnostics.iter().map(|d| d.message.as_str()).collect();
    assert_eq!(out.diagnostics.iter().map(|d| d.code).collect::<Vec<_>>(), ["B0960"], "{messages:#?}");
    assert!(messages[0].contains("`.tint` on `Image`"), "{messages:#?}");
}
