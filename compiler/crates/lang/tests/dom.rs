//! The DOM renderer (ADR 0004): a view is a function called once over signals,
//! its state reads bound where the body places them; everything else is the TypeScript backend's.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom").join(name);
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
    Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() }
}

fn build(root: &Path, file: &str, options: &Options) -> bloom_lang::Output {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    compile(&source, &path.to_string_lossy(), options)
}

#[test]
fn sibling_effects_run_in_their_own_branch_once_in_source_order() {
    let source = r#"public struct Reader: View {
  let item: String?
  func record(_ activity: String) {}
  public var body: some View {
    if let opened = item {
      Text(opened)
        .task(id: opened) { record("read") }
        .onChange(of: opened) { _, _ in record("changed") }
        .task(id: opened) { record("reply") }
        .frame(width: .full)
      Text("actions")
    } else {
      Text("empty").task { record("emptyTask") }
      Text("footer")
    }
  }
}"#;
    let out = compile(source, "Reader.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert_eq!(js.matches("$task(async").count(), 3, "{js}");
    assert_eq!(js.matches("$onChange<string>(").count(), 1, "{js}");
    let branch = js.find("$switch(").expect("the arms");
    let read = js.find("\"read\"").expect("the first task");
    let changed = js.find("\"changed\"").expect("the change");
    let reply = js.find("\"reply\"").expect("the second task");
    let empty = js.find("\"emptyTask\"").expect("the other arm");
    assert!(branch < read && read < changed && changed < reply && reply < empty, "{js}");
}

#[test]
fn a_supplied_view_tracks_its_prop_inside_a_row() {
    let source = r#"public struct Preferences: View {
      let control: View
      var body: some View { GroupedSectionItem("Haptics").trailing(control) }
    }"#;
    let out = compile(source, "Preferences.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("$r(() => props.control)"), "{}", out.code);
}

/// `Grid` and its own modifiers, and a button's `.stopPropagation()`, are drawn by the DOM runtime (Gemies' catalogue).
#[test]
fn a_grid_and_a_buttons_stop_propagation_are_drawn() {
    let source = r#"public struct Catalogue: View {
      let names: [String]
      var body: some View {
        Grid {
          for name in names {
            HStack {
              Text(name)
              Button("Chat").stopPropagation().onPress { }
            }
            .onPress { }
          }
        }
        .columns(2)
        .minCellWidth("320")
        .spacing(.md)
        .stretchItems()
      }
    }"#;
    let out = compile(source, "Catalogue.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for name in ["Grid(", "m$minCellWidth(", "m$stretchItems(", "m$stopPropagation("] {
        assert!(out.code.contains(name), "{name}: {}", out.code);
    }
}

#[test]
fn an_optional_control_tracks_updates_while_the_same_branch_is_visible() {
    let source = r#"public struct Preferences: View {
      let control: View?
      var body: some View {
        if let visible = control {
          GroupedSectionItem("Account").trailing(visible)
        }
      }
    }"#;
    let out = compile(source, "Preferences.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("$r(() => $t0$())"), "{}", out.code);
}

#[test]
fn grouped_separator_is_emitted_on_the_section() {
    let source = r#"view Rows {
      body { GroupedSection { GroupedSectionItem("Language") }.separator(.line) }
    }"#;
    let out = compile(source, "Rows.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$separator(GroupedSection("), "{}", out.code);
}

#[test]
fn grouped_row_parts_are_emitted_as_dom_modifiers() {
    let source = r#"view Row {
      body {
        GroupedSectionItem("Device")
          .leadingView(Text("Phone"))
          .description("System")
          .descriptionLines(0)
          .value("Android")
          .chevron()
      }
    }"#;
    let out = compile(source, "Row.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for modifier in ["leadingView", "descriptionLines", "value", "chevron"] {
        assert!(out.code.contains(&format!("m${modifier}(")), "{}", out.code);
    }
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
    assert!(js.contains("const [prefs, setPrefs] = $state<Prefs>(\"prefs:Prefs\", "), "{js}");
    // A handler reads the value now and writes through the setter: no updater.
    assert!(js.contains("setOpened(opened() + 1);"), "{js}");
    assert!(js.contains("setPrefs(Prefs$setting(prefs(), key, on));"), "{js}");
    // The switch's value is a getter its node binds: a write updates that switch alone.
    assert!(js.contains("Toggle([$r(() => Prefs$isOn(prefs(), $v(key))), (on: boolean) =>"), "{js}");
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
fn an_optional_hold_stays_live_alongside_the_tap() {
    let source = r#"public struct Place: View {
  public let open: () -> Void
  public let hold: (() -> Void)?
  public var body: some View {
    ZStack { Text("Place") }.onPress { open() }.onLongPress(hold)
  }
}"#;
    let file = "Sources/Settings/Place.bloom";
    let root = package("optional_hold", &[("Package.bloom", MANIFEST), (file, source)]);
    let out = build(&root, file, &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$onLongPress(m$onPress("), "{}", out.code);
    assert!(out.code.contains("$r(() => props.hold)"), "{}", out.code);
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
fn a_row_that_is_an_if_is_kept_by_its_arms_ids() {
    // Mention's composer draws each box as `if … { A(…).id(k1) } else { B(…).id(k2) }`: kept by its item, a value, the row was made
    // again on each edit (a new field, its caret back at the start). Each arm's `.id` is the row's key, picked by the same test.
    let source = r#"public struct Item {
  public let id: String
  public var title: String
}

public struct Rows: View {
  let items: [Item]
  @State private var preview = false

  var body: some View {
    VStack {
      for item in items {
        if preview {
          Text(item.title).id("\(item.id)-preview")
        } else if item.title.isEmpty {
          Text("Empty").id("\(item.id)-empty")
        } else {
          Text(item.title).id(item.id)
        }
      }
    }
  }
}"#;
    let file = "Sources/Settings/Rows.bloom";
    let root = package("row_if_key", &[("Package.bloom", MANIFEST), (file, source)]);
    let out = build(&root, file, &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(
        js.contains(
            "(item, $index) => (preview()) ? (`${item().id}-preview`) : (((item().title.length === 0)) ? (`${item().id}-empty`) : (item().id))))"
        ),
        "{js}"
    );
}

#[test]
fn what_the_runtime_does_not_draw_is_an_error_naming_it() {
    let root = package(
        "unsupported",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/Chart.bloom",
                "public struct Chart: View {\n  var body: some View {\n    CarouselItem(Text(\"a\"))\n  }\n}\n",
            ),
        ],
    );
    let out = build(&root, "Sources/Settings/Chart.bloom", &dom());
    let codes: Vec<&str> = out.diagnostics.iter().map(|d| d.code).collect();
    assert_eq!(codes, ["B0960"], "{:#?}", out.diagnostics);
    assert!(out.diagnostics[0].message.contains("`CarouselItem`"), "{}", out.diagnostics[0].message);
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
fn decorative_text_can_be_hidden_from_assistive_technology() {
    let root = package(
        "decorative_text",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/Ornament.bloom",
                r#"public struct Ornament: View {
  let decorative: Bool
  var body: some View {
    Text("Welcome").accessibilityHidden(decorative)
  }
}"#,
            ),
        ],
    );
    let out = build(&root, "Sources/Settings/Ornament.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$accessibilityHidden(Text("), "{}", out.code);
    assert!(out.code.contains("props.decorative"), "{}", out.code);
}

#[test]
fn mention_batch_ones_controls_draw() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/DeckSettings.bloom");
    let root =
        package("deck", &[("Package.bloom", MANIFEST), ("Sources/Settings/DeckSettings.bloom", source)]);
    let out = build(&root, "Sources/Settings/DeckSettings.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    // A glyph is the DOM's own table's path, never Bloom's React component, written in the module that draws it (the glyphs the file
    // draws and the one it imports itself alike): the bundler keeps it with the views that draw it, never in the chunk every page loads.
    assert!(out.code.lines().any(|l| l.starts_with("const GlyphMetaFbArrowright = \"M")), "{}", out.code);
    assert!(!out.code.contains("from \"@oxy.so/bloom-language/dom/glyphs\""), "{}", out.code);
    for node in [
        "SettingsSection(",
        "SettingsSelect(",
        "Admonition(",
        "Checkbox(",
        "m$liveRegion(",
        "Icon(GlyphMetaFbArrowright)",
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
      .topToolbar({ title: "Add panel" })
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
    assert!(
        js.contains("m$presented(m$dismissOnBackdrop(m$frame(m$topToolbar(m$label(Dialog(() => ["),
        "{js}"
    );
    assert!(js.contains("{ title: \"Add panel\" }"), "{js}");
    assert!(js.contains("[$r(() => open()), (_: boolean) => {"), "{js}");
    assert!(!js.contains("\"react"), "{js}");
}

#[test]
fn sheet_presents_a_lazy_bottom_sheet_with_a_menu() {
    let source = r#"public struct Actions: View {
  @State var visible = false
  var body: some View {
    Button("Open").onPress { visible = true }.sheet(visible, {
      BottomSheet {
        Menu(Button("Actions")) { Item("Close").keepOpen().onPress { visible = false } }
      }.detached().label("Options")
    }, { title: "Options", onDismiss: { visible = false } })
  }
}"#;
    let file = "Sources/Settings/Actions.bloom";
    let root = package("sheet", &[("Package.bloom", MANIFEST), (file, source)]);
    let out = build(&root, file, &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for call in [
        "m$sheet(",
        "$r(() => visible())",
        "() => m$label(m$detached(BottomSheet(",
        "Menu(Button(",
        "onDismiss: () =>",
    ] {
        assert!(out.code.contains(call), "Missing {call}: {}", out.code);
    }
}

#[test]
fn a_namespace_is_a_type_a_function_takes() {
    let src = r#"func presented(_ source: View, open: Bool, scope: Namespace) -> View {
  source.sheet(open) { BottomSheet { Text("Ready") }.glassID("ask", scope).glassTransition(.matchedGeometry) }
}

public struct Handed: View {
  @Namespace private var glass
  @State var open = false
  var body: some View { presented(Button("Ask").glassID("ask", glass), open: open, scope: glass) }
}"#;
    let file = "Sources/Settings/Handed.bloom";
    let root = package("namespace-handed", &[("Package.bloom", MANIFEST), (file, src)]);
    let out = build(&root, file, &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    // A namespace is an identity, never a live value: the function takes it as it is.
    assert!(out.code.contains("scope: object"), "{}", out.code);
    assert!(out.code.contains("open: Value<boolean>"), "{}", out.code);
    assert_eq!(out.code.matches("m$glassID(").count(), 2, "{}", out.code);
}

#[test]
fn a_presentation_view_reads_whether_it_is_open_where_it_changes() {
    // A matched sheet handed on through a view (Stories' `StoryPresentation`): its open flag, its source and its glass id stay
    // signals of the view's props, so opening it opens the sheet in place and the card grows out of the source. A function did
    // not: its arguments are read once, the caller's region drew the sheet anew already open, and it rose from the window's foot.
    let src = r#"struct Presenting: View {
  let source: View
  let isPresented: Bool
  let front: String
  let scope: Namespace
  var body: some View {
    source.sheet(isPresented) { BottomSheet { Text("Ready") }.glassID(front, scope).glassTransition(.matchedGeometry) }
  }
}

public struct Ring: View {
  @Namespace private var glass
  @State var open = false
  var body: some View {
    Presenting(source: Button("Ana").glassID("ana", glass).onPress { open = true }, isPresented: open, front: "ana", scope: glass)
  }
}"#;
    let file = "Sources/Settings/Ring.bloom";
    let root = package("presentation-view", &[("Package.bloom", MANIFEST), (file, src)]);
    let out = build(&root, file, &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    // The source the presentation reads is a region of its nodes (`$nodes`), which the modifier takes as any view.
    assert!(
        out.code.contains("m$sheet($nodes($r(() => props.source)), $r(() => props.isPresented)"),
        "{}",
        out.code
    );
    assert!(out.code.contains("$r(() => props.front), $r(() => props.scope)"), "{}", out.code);
    assert!(out.code.contains("get isPresented() {"), "{}", out.code);
}

#[test]
fn a_glass_sheet_closes_through_the_owners_writable_signal_only() {
    let make = |declaration: &str, condition: &str| {
        format!(
            r#"public struct Actions: View {{
        @Namespace private var glass
        {declaration}
        var body: some View {{
          Button("Ask").glassID("ask", glass).sheet({condition}) {{
            BottomSheet {{ Text("Ready") }}.glassID("ask", glass).glassTransition(.matchedGeometry)
          }}
        }}
        }}"#
        )
    };
    let file = "Sources/Settings/Actions.bloom";
    for (name, declaration, condition, setter) in [
        ("state", "@State var open = false", "open", Some("() => setOpen(false)")),
        ("binding", "@Binding var open: Bool", "open", Some("() => props.open[1](false)")),
        ("controlled", "let open: Bool", "open == true", None),
    ] {
        let src = make(declaration, condition);
        let root = package(&format!("glass-sheet-{name}"), &[("Package.bloom", MANIFEST), (file, &src)]);
        let out = build(&root, file, &dom());
        assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
        assert!(
            out.code.contains("m$glassTransition(") && out.code.matches("m$glassID(").count() == 2,
            "{}",
            out.code
        );
        if let Some(setter) = setter {
            assert!(out.code.contains(setter), "{}", out.code);
        } else {
            assert!(!out.code.contains("(false)"), "{}", out.code);
        }
    }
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

/// A Bloom page has no React to draw a TS component or run a TS hook: each is B0961 at compile
/// time, never a throw at mount.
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
    assert!(found.iter().any(|(_, m)| m.contains("a TS hook")), "{found:#?}");
    assert!(found.iter().any(|(_, m)| m.contains("a TS component (`Badge`)")), "{found:#?}");
}

/// What only React gave a function or a TS caller is B0961 too: a view handed where TS takes a React
/// element (it crossed as `toElement`), a function's `@State var` (a hook's `useState`) and a TS
/// component built outside a view. A function's `UniqueID()` is the DOM's own `$uniqueId()`.
#[test]
fn react_interop_outside_a_view_is_b0961() {
    let root = package(
        "react-interop",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/sheet.ts",
                "import type { ReactNode } from 'react';\nexport function presentSheet(render: () => ReactNode): void { render(); }\nexport function Badge(props: { title: string }): null { return null; }\n",
            ),
            (
                "Sources/Settings/Opener.bloom",
                r#"import { Badge, presentSheet } from "./sheet"

public func open() {
  presentSheet { Text("Details") }
}

public func useRow() -> String? {
  @State var open: String? = none
  return open
}

public func badge() -> Foreign {
  Badge(title: "plain")
}
"#,
            ),
        ],
    );
    let options = Options { allow_ts_imports: true, ..dom() };
    let out = build(&root, "Sources/Settings/Opener.bloom", &options);
    let found: Vec<(&str, &str)> = out.diagnostics.iter().map(|d| (d.code, d.message.as_str())).collect();
    assert!(found.iter().all(|(code, _)| *code == "B0961"), "{found:#?}");
    assert!(found.iter().any(|(_, m)| m.contains("where TS takes a React element")), "{found:#?}");
    assert!(found.iter().any(|(_, m)| m.contains("`@State var open` in a function")), "{found:#?}");
    assert!(found.iter().any(|(_, m)| m.contains("a TS component (`Badge`)")), "{found:#?}");
    assert_eq!(found.len(), 3, "{found:#?}");

    let root = package(
        "unique-id",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/Identity.bloom",
                "public func useIdentity() -> UniqueID {\n  @State var id = UniqueID()\n  return id\n}\n",
            ),
        ],
    );
    let out = build(&root, "Sources/Settings/Identity.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("const id = $uniqueId();") && !out.code.contains("react"), "{}", out.code);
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
        js.contains(
            "Observable, Text, VStack, m$onPress, untrack as $untrack } from \"@oxy.so/bloom-language/dom\";"
        ),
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

/// A model reached through another model's member (oxy's `account.phase`, which reads `self.session.isAuthResolved`):
/// the view's observation of `account` cannot see `session`, so the read is `$get`, which subscribes the computation
/// it runs in (Swift's `@Observable` tracks it). A read through the view's own observation stays a plain one.
#[test]
fn a_model_read_through_another_models_member_is_tracked_where_it_runs() {
    let source = "@Observable\npublic final class Session {\n  public var resolved: Bool = false\n  public init() {}\n}\n\nfinal class Backend {\n  let session = Session()\n  init() {}\n}\n\n@Observable\npublic final class Account {\n  public var pending: Bool = false\n  let backend = Backend()\n  public init() {}\n  public var session: Session { self.backend.session }\n  public var ready: Bool { self.session.resolved && !self.pending }\n}\n\npublic struct Badge: View {\n  let account: Account\n  public var body: some View {\n    VStack {\n      if account.ready {\n        Text(\"ready\")\n      }\n      Text(account.pending ? \"busy\" : \"idle\")\n    }\n  }\n}\n";
    let root = package(
        "observable-nested",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/Badge.bloom", source)],
    );
    let out = build(&root, "Sources/Settings/Badge.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("Account$session(self).$get(\"resolved\")"), "{js}");
    assert!(js.contains("self.$get(\"pending\")"), "{js}");
    assert!(js.contains("account$observed().pending"), "{js}");
    assert!(!js.contains("account$observed().$get"), "{js}");
}

/// A branch's test that needs a temp (an enum with a payload compared, oxy's `account.phase == OxyAccountPhase.resolving`) reads
/// it inside the switch's getter: a temp before the switch was read once, so the account button kept its skeleton.
#[test]
fn a_reactive_test_that_needs_a_temp_reads_it_in_the_switch() {
    let source = "public enum Phase: Equatable {\n  case resolving\n  case signedIn(String)\n}\n\n@Observable\npublic final class Account {\n  public var id: String? = none\n  public init() {}\n  public var phase: Phase {\n    if let id = self.id { return .signedIn(id) }\n    return .resolving\n  }\n}\n\npublic struct Badge: View {\n  let account: Account\n  public var body: some View {\n    if account.phase == Phase.resolving {\n      Text(\"wait\")\n    } else {\n      Text(\"ready\")\n    }\n  }\n}\n";
    let root = package(
        "reactive-test-temp",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/Badge.bloom", source)],
    );
    let out = build(&root, "Sources/Settings/Badge.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    let switch = js.find("$switch(() => ((() => {").unwrap_or_else(|| panic!("the test's own getter: {js}"));
    let phase = js.find("Account$phase(account$observed())").unwrap_or_else(|| panic!("{js}"));
    assert!(phase > switch, "the phase is read inside the switch: {js}");
}

/// Reading a class property before the switch subscribed the supplied content to the entire
/// observable. Each keystroke then rebuilt the form and replaced the focused field.
#[test]
fn a_switch_on_observable_state_keeps_its_read_inside_the_selector() {
    let source = include_str!("../../../test/bloom/slot-field.bloom");
    let out = compile(source, "SlotSignup.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("$derive(() => flow$observed().stage)"), "{js}");
    assert!(!js.contains(" = flow$observed().stage;"), "{js}");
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
        js.contains("import { $r, $state, Button, Text, m$onPress, openURLAction } from \"@oxy.so/bloom-language/dom\";"),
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
    assert!(js.contains("const safeArea = $safeAreaInsets();"), "{js}");
    assert!(js.contains("const content = $contentInsets();"), "{js}");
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
    // A `Glyph` value in a DOM module is the DOM's glyph (its path, written in the module), not Bloom's React icon.
    assert!(js.lines().any(|l| l.starts_with("const Glyph") && l.contains(" = \"M")), "{js}");
    assert!(!js.contains("from \"@oxy.so/bloom-language/dom/glyphs\""), "{js}");
    assert!(!js.contains("@oxy.so/bloom/icons") && !js.contains("\"react"), "{js}");

    // A submenu is a row that opens its own rows (`Submenu`), one level deep.
    let root = package(
        "menu_submenu",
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
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("Submenu(\"Share\", Item(\"Copy link\"))"), "{}", out.code);
}

/// `if let` in a body (the bench's Unwrapped screen): each unwrapped value a computation made
/// before the branch, a later clause's read only once the clauses before it hold, the name read
/// `$t$()` where the arm uses it (`$unwrapped($t)`, its last value once it is none); the arm is
/// chosen by the tests alone.
#[test]
fn if_let_unwraps_into_a_getter_the_arm_reads() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/Unwrapped.bloom");
    let root =
        package("unwrapped", &[("Package.bloom", MANIFEST), ("Sources/Settings/Unwrapped.bloom", source)]);
    let out = build(&root, "Sources/Settings/Unwrapped.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("const $t0 = $derive(() => names());"), "{js}");
    assert!(js.contains("const $t0$ = $unwrapped($t0);"), "{js}");
    assert!(js.contains("$switch(() => (($t0() != null) && ($t0$().length > 0)) ? 0 : "), "{js}");
    assert!(js.contains("Text($r(() => `${$t0$().length} names`))"), "{js}");
    assert!(js.contains("$each(() => $t0$(),"), "{js}");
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
    assert!(js.contains("Icon($r(() => on() ? GlyphVolumeOff : GlyphVolumeUp))"), "{js}");
    // Where Bloom's TS types resolve, a glyph component is typed as a view; a ternary of two is
    // still no branch (its arms name components).
    let glyph = |name: &str| {
        format!(
            "export declare const {name}: import(\"react\").ForwardRefExoticComponent<{{ size?: number }}>;\n"
        )
    };
    let (mute, up) = (glyph("GlyphVolumeOff"), glyph("GlyphVolumeUp"));
    let bloom =
        r#"{ "name": "@oxy.so/bloom", "exports": { "./icons/Ri*": { "types": "./icons/Ri*.d.ts" } } }"#;
    let root = package(
        "ternary-glyph-typed",
        &[
            ("Package.bloom", MANIFEST),
            ("Sources/Settings/Fixed.bloom", source),
            ("node_modules/@oxy.so/bloom/package.json", bloom),
            ("node_modules/@oxy.so/bloom/icons/GlyphVolumeOff.d.ts", mute.as_str()),
            ("node_modules/@oxy.so/bloom/icons/GlyphVolumeUp.d.ts", up.as_str()),
        ],
    );
    let out = build(&root, "Sources/Settings/Fixed.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    // The ternary stays Icon's (reactive) value: it is not turned into a `$switch` branch of views.
    assert!(out.code.contains("on() ? GlyphVolumeOff : GlyphVolumeUp"), "{}", out.code);
    assert!(!out.code.contains("$switch((on"), "{}", out.code);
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
    let (mute, up) = (glyph("GlyphVolumeOff"), glyph("GlyphVolumeUp"));
    let bloom =
        r#"{ "name": "@oxy.so/bloom", "exports": { "./icons/Ri*": { "types": "./icons/Ri*.d.ts" } } }"#;
    for (name, typed) in [("icon-glyph-bare", false), ("icon-glyph-typed", true)] {
        let mut files = vec![("Package.bloom", MANIFEST), ("Sources/Settings/Mute.bloom", source)];
        if typed {
            files.extend([
                ("node_modules/@oxy.so/bloom/package.json", bloom),
                ("node_modules/@oxy.so/bloom/icons/GlyphVolumeOff.d.ts", mute.as_str()),
                ("node_modules/@oxy.so/bloom/icons/GlyphVolumeUp.d.ts", up.as_str()),
            ]);
        }
        let root = package(name, &files);
        let out = build(&root, "Sources/Settings/Mute.bloom", &dom());
        assert!(out.diagnostics.is_empty(), "{name}: {:#?}", out.diagnostics);
        let js = out.code;
        assert!(js.contains("Icon($r(() => muted() ? GlyphVolumeOff : GlyphVolumeUp))"), "{name}: {js}");
        assert!(js.contains("Icon(GlyphVolumeUp)"), "{name}: {js}");
        assert!(js.contains("const GlyphVolumeUp = \"M"), "{name}: {js}");
        assert!(!js.contains("from \"@oxy.so/bloom-language/dom/glyphs\""), "{name}: {js}");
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

#[test]
fn a_multiline_chat_draft_uses_the_dom_field_binding() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/ComposeMessage.bloom");
    let root = package(
        "composer",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/ComposeMessage.bloom", source)],
    );
    let out = build(&root, "Sources/Settings/ComposeMessage.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$multiline(TextField([draft, setDraft] as const"), "{}", out.code);
}

/// What the DOM does not draw yet is an error naming it. (`.collapsible` on a search and the router's screen focus are drawn now,
/// so this uses a modifier the DOM runtime has no function for: `.onHover` and `.allowsHitTesting` are drawn now.)
#[test]
fn an_undrawn_modifier_is_named_on_the_dom() {
    let source = "public struct Find: View {\n  var body: some View {\n    Text(\"Find\")\n      .hoverGroup()\n  }\n}\n";
    let root = package("find", &[("Package.bloom", MANIFEST), ("Sources/Settings/Find.bloom", source)]);
    let out = build(&root, "Sources/Settings/Find.bloom", &dom());
    let codes: Vec<&str> = out.diagnostics.iter().map(|d| d.code).collect();
    assert_eq!(codes, ["B0960"], "{:#?}", out.diagnostics);
    assert!(out.diagnostics[0].message.contains("`.hoverGroup`"), "{}", out.diagnostics[0].message);
}

#[test]
fn static_chat_shell_navigation_is_built_only_when_its_presentation_reads_it() {
    let source = r#"public struct Adaptive: View {
  var body: some View {
    AiChatShell(Text("Conversation"), { sidebar: Text("Desktop"), mobileSidebar: Text("Mobile") })
  }
}
"#;
    let file = "Sources/Settings/Adaptive.bloom";
    let root = package("adaptive_navigation", &[("Package.bloom", MANIFEST), (file, source)]);
    let out = build(&root, file, &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("get sidebar()") && out.code.contains("get mobileSidebar()"), "{}", out.code);
}

#[test]
fn reading_composer_state_does_not_rebuild_attachment_views() {
    let source = r#"public struct Answer: View {
  @State private var draft = ""
  @State private var sending = false
  var body: some View {
    Composer($draft, { layout: "pill", busy: sending, leading: Text("Attach"), onSubmit: { text in sending = true } })
  }
}
"#;
    let file = "Sources/Settings/Answer.bloom";
    let root = package("composer_fields", &[("Package.bloom", MANIFEST), (file, source)]);
    let out = build(&root, file, &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("get leading()") && out.code.contains("get busy()"), "{}", out.code);
    assert_eq!(out.code.matches("Text(\"Attach\")").count(), 1, "{}", out.code);
}

#[test]
fn a_floating_bottom_toolbar_shares_its_button_material_and_preserves_the_group() {
    let source = r#"public struct Actions: View {
        var body: some View {
            BottomToolbar(Button("New"), ToolbarGroup(Button("Search"), Button("Account"))).presentation(.floating)
        }
    }"#;
    let output = compile(source, "Actions.bloom", &dom());
    assert!(output.diagnostics.is_empty(), "{:#?}", output.diagnostics);
    for symbol in
        ["bottomToolbarControlEnvironment(\"floating\")", "ToolbarGroup($provide", "buttonStyle, \"plain\""]
    {
        assert!(output.code.contains(symbol), "expected {symbol} in {}", output.code);
    }
}

/// `.haptics(enabled)` is an environment value for a device that vibrates; the web has nothing to turn
/// off, so the DOM builds the view as it is (before, `B0960`: the modifier was not drawn at all).
#[test]
fn haptics_is_a_modifier_the_web_has_nothing_to_draw_for() {
    let source = r#"public struct Quiet: View {
  let haptics: Bool
  var body: some View {
    VStack { Text("hola") }.haptics(haptics)
  }
}
"#;
    let root = package("haptics", &[("Package.bloom", MANIFEST), ("Sources/Settings/Quiet.bloom", source)]);
    let out = build(&root, "Sources/Settings/Quiet.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(out.code.contains("m$haptics"), "{}", out.code);
}

/// `.aliaLight(corner, paused)` is Alia's light: the DOM draws it (`m$aliaLight`, `src/dom/alia-light.ts`), the corner
/// as a token of the corner scale and the pause as a value of the app, followed when it changes.
#[test]
fn alia_light_is_drawn_round_the_view_with_its_corner_and_its_pause() {
    let source = r#"public struct Launcher: View {
  let busy: Bool
  var body: some View {
    VStack {
      Button("Ask Alia").onPress { }.aliaLight()
      Text("Card").padding(.md).corner(.xl).aliaLight(.xl, busy)
    }
  }
}
"#;
    let root =
        package("alia-light", &[("Package.bloom", MANIFEST), ("Sources/Settings/Launcher.bloom", source)]);
    let out = build(&root, "Sources/Settings/Launcher.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(out.code.contains("m$aliaLight(") && out.code.contains("\"xl\""), "{}", out.code);
    assert!(out.code.contains("busy"), "the pause is the app's value: {}", out.code);
}

/// The display and chat nodes are the DOM runtime's: a view that draws each compiles with no B0960 and
/// calls the runtime's function with the arguments the program wrote (a record stays a record).
/// `.hitSlop` is a DOM modifier (a press that reaches past the view), not a B0960.
#[test]
fn a_hit_slop_is_drawn() {
    let source = r#"public struct Slop: View {
      var body: some View {
        VStack { Text("x") }.onPress { }.hitSlop(.md).hitSlop(.top, .none)
      }
    }"#;
    let root = package("slop", &[("Package.bloom", MANIFEST), ("Sources/Settings/Slop.bloom", source)]);
    let out = build(&root, "Sources/Settings/Slop.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$hitSlop("), "{}", out.code);
}

/// Mention's G11: the bars (a video's progress among them), the trend line and the capped row of pills are DOM nodes (no B0960).
#[test]
fn the_meter_nodes_are_drawn() {
    let source = r#"public struct Meters: View {
      let series: [Double]
      let links: [String]
      var body: some View {
        VStack {
          StatBar("Storage", 40.0, 100.0).tint(.success).thickness(.sm).rangeLabels("0", "100").trailing(Text("40%"))
          SplitBar("Flow", 62.0, "In", "Out").trackTint(.border)
          ProgressBar(12.0, 48.0).tint(.white).trackTint(.white.opacity(0.25)).thickness("3").decorative()
          Meter(3.0, 5.0).valueText("3 of 5")
          Sparkline(series, { width: 50, height: 24 }).shape(.sharp).tint(.positive).filled(false)
          CappedChipRow {
            for link in links {
              Chip(link)
            }
          }
          .lines(2)
          .spacing(.sm)
        }
      }
    }"#;
    let root = package("meters", &[("Package.bloom", MANIFEST), ("Sources/Settings/Meters.bloom", source)]);
    let out = build(&root, "Sources/Settings/Meters.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for call in [
        "StatBar(",
        "SplitBar(",
        "ProgressBar(",
        "Meter(",
        "m$decorative(",
        "m$valueText(",
        "Sparkline(",
        "CappedChipRow(",
        "m$tint(",
        "m$trackTint(",
        "m$thickness(",
        "m$rangeLabels(",
        "m$trailing(",
        "m$shape(",
        "m$filled(",
        "m$lines(",
        "m$spacing(",
    ] {
        assert!(out.code.contains(call), "no `{call}` in:\n{}", out.code);
    }
}

#[test]
fn the_display_and_chat_nodes_are_drawn() {
    let source = r#"public struct Gallery: View {
      @State var on = false
      var body: some View {
        VStack {
          Avatar("", { name: "Nate" }).size(.lg).verified()
          AgentAvatar({ preset: "blue_beret" }).size(.xl).label("Alia")
          Badge("3").tint(.success).size(.sm)
          Badge(120).max(99)
          Chip("Swift").toggle($on).style(.outline)
          Skeleton("circle").frame(width: "4xl", height: "4xl")
          SkeletonGroup { Skeleton("text") }
          EmptyState("No messages").icon(.chat3).description("Say hello")
          Card { Text("in a card") }.style(.outline).axis(.horizontal)
          Image("data:image/png;base64,AAAA", "Mark").contentFit(.contain)
          MessageBubble("incoming", "hello").groupPosition(.last)
          MessageBubble("outgoing", Markdown("**hi**").streaming())
          TypingBubble().label("Typing")
        }
      }
    }"#;
    let root = package("gallery", &[("Package.bloom", MANIFEST), ("Sources/Settings/Gallery.bloom", source)]);
    let out = build(&root, "Sources/Settings/Gallery.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for call in [
        "Avatar(",
        "AgentAvatar(",
        "Badge(",
        "Chip(",
        "Skeleton(",
        "SkeletonGroup(",
        "EmptyState(",
        "Card(",
        "Image(",
        "MessageBubble(",
        "TypingBubble(",
        "Markdown(",
        "m$groupPosition(",
        "m$streaming(",
        "m$toggle(",
        "m$axis(",
    ] {
        assert!(out.code.contains(call), "no `{call}` in:\n{}", out.code);
    }
    assert!(
        out.code.contains("{ name: \"Nate\" }") && out.code.contains("{ preset: \"blue_beret\" }"),
        "{}",
        out.code
    );
}

/// The camera is the DOM runtime's: a program that draws a `CameraPreview` over its controller and takes a photo compiles with
/// no B0960, the preview re-read where the controller's camera, flash, torch or zoom change, and a bleeding sheet's own modifiers
/// reach the runtime.
#[test]
fn the_camera_and_a_bleeding_sheet_are_drawn() {
    let source = r#"public struct Panel: View {
      @State var open = true
      @State private var camera = CameraController()
      var body: some View {
        VStack { Text("under") }
          .sheet(open, {
            BottomSheet {
              ZStack {
                CameraPreview(camera: camera).frame(maxWidth: .full, maxHeight: .full)
                Button(Icon(.camera)).label("Take").onPress {
                  Task.run { _ in let photo = await camera.capture() }
                }
              }.aspectRatio(0.75).safeAreaPadding(.bottom)
            }
            .detached(false).dragIndicator(.hidden).presentationCornerRadius(34).bleed()
          }, { onDismiss: { open = false } })
      }
    }"#;
    let root =
        package("camera_panel", &[("Package.bloom", MANIFEST), ("Sources/Settings/Panel.bloom", source)]);
    let out = build(&root, "Sources/Settings/Panel.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for part in [
        "CameraController$$init(",
        "CameraPreview(",
        "m$presentationCornerRadius(",
        "m$bleed(",
        "m$safeAreaPadding(",
    ] {
        assert!(out.code.contains(part), "no `{part}` in:\n{}", out.code);
    }
}

/// A view's own `init` is not a handle (a caller's ref reaches `public func`s, and `init` is how the view is made): it draws.
#[test]
fn a_view_with_an_explicit_init_is_drawn() {
    let source = "public struct MenuButton: View {\n  public init() {}\n  public var body: some View { Button(Text(\"Menu\")) }\n}\n";
    let root = package(
        "explicit_init",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/MenuButton.bloom", source)],
    );
    let out = build(&root, "Sources/Settings/MenuButton.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
}

/// A view's own function that returns a view reads its models where the body calls it: the body is drawn again when one changes.
#[test]
fn a_view_function_that_draws_subscribes_the_view_to_the_models_it_reads() {
    let source = "@Observable\npublic final class Roster {\n  public static let shared = Roster()\n  public private(set) var names: [String] = []\n  public init() {}\n  public func set(_ next: [String]) { names = next }\n}\n\npublic struct Panel: View {\n  private let roster = Roster.shared\n\n  func list() -> some View {\n    VStack {\n      for name in roster.names { Text(name) }\n    }\n  }\n\n  public var body: some View {\n    list()\n  }\n}\n";
    let root = package("roster", &[("Package.bloom", MANIFEST), ("Sources/Settings/Panel.bloom", source)]);
    let out = build(&root, "Sources/Settings/Panel.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    // The function reads the model through its observation, so what draws it is drawn again when the model changes.
    assert!(out.code.contains("roster$observed().names"), "{}", out.code);
}

/// A value a view's own function looks up (`func find() -> String?`) in a model is read through the model's observation, so the screen that
/// shows it when the lists arrive is drawn again by them (the gemie's chat stayed a skeleton).
#[test]
fn a_view_function_that_looks_something_up_subscribes_the_view() {
    let source = "@Observable\npublic final class Roster {\n  public static let shared = Roster()\n  public private(set) var names: [String] = []\n  public init() {}\n  public func set(_ next: [String]) { names = next }\n}\n\npublic struct Find: View {\n  private let roster = Roster.shared\n\n  func first() -> String? {\n    var found: String? = none\n    for name in roster.names { if found == none { found = name } }\n    return found\n  }\n\n  public var body: some View {\n    if let name = first() { Text(name) } else { Text(\"none\") }\n  }\n}\n";
    let root =
        package("find_subscribes", &[("Package.bloom", MANIFEST), ("Sources/Settings/Find.bloom", source)]);
    let out = build(&root, "Sources/Settings/Find.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("roster$observed().names"), "{}", out.code);
    // The observation is made right after the member that holds the model, before the function that reads it is called.
    let observed_at = out.code.find("const roster$observed").expect("the observation");
    let function_at = out.code.find("const first").expect("the function");
    assert!(observed_at < function_at, "{}", out.code);
}

/// The window's size class is observed: a view that reads `Viewport.shared.regular` through a member is drawn again when it changes.
#[test]
fn a_view_reading_the_viewport_is_subscribed_to_it() {
    let source = "public struct Pick: View {\n  private let viewport = Viewport.shared\n  public var body: some View {\n    if viewport.regular { Text(\"menu\") } else { Text(\"slider\") }\n  }\n}\n";
    let root = package("viewport", &[("Package.bloom", MANIFEST), ("Sources/Settings/Pick.bloom", source)]);
    let out = build(&root, "Sources/Settings/Pick.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("viewport$observed"), "{}", out.code);
}

/// `.onDisappear { … }` is the view's cleanup: a block of statements that runs when the view goes (it was emitted as a call of a block, which no JavaScript parses).
#[test]
fn a_views_on_disappear_is_its_cleanup() {
    let source = "public struct Link: View {\n  public let hits: Counter\n  public var body: some View {\n    Text(\"x\")\n      .onAppear { hits.count = 1 }\n      .onDisappear { hits.count = 0 }\n  }\n}\n@Observable\npublic final class Counter {\n  public var count: Int = 0\n  public init() {}\n}\n";
    let root = package("disappear", &[("Package.bloom", MANIFEST), ("Sources/Settings/Link.bloom", source)]);
    let out = build(&root, "Sources/Settings/Link.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("return () => {"), "{}", out.code);
    assert!(!out.code.contains("({\n"), "{}", out.code);
}

/// The window being `lg` wide is observed too: a shell that draws a Deck only from `lg` is drawn again when the window crosses it.
#[test]
fn a_view_reading_the_wide_viewport_is_subscribed_to_it() {
    let source = "public struct Shell: View {\n  private let viewport = Viewport.shared\n  public var body: some View {\n    if viewport.wide { Text(\"deck\") } else { Text(\"main\") }\n  }\n}\n";
    let root =
        package("viewportwide", &[("Package.bloom", MANIFEST), ("Sources/Settings/Shell.bloom", source)]);
    let out = build(&root, "Sources/Settings/Shell.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("viewport$observed"), "{}", out.code);
    assert!(out.code.contains(".wide"), "{}", out.code);
}

/// A class another file declares and this one constructs (`Dictation()`) is imported as a value, not as a type.
#[test]
fn a_constructed_class_is_imported_as_a_value() {
    let model =
        "@Observable\npublic final class Recorder {\n  public var level: Int = 0\n  public init() {}\n}\n";
    let model_without_init =
        "@Observable\npublic final class Dictation {\n  public var phase: String = \"idle\"\n}\n";
    let view = "import Sources\n\npublic struct Mic: View {\n  @State private var dictation: Dictation = Dictation()\n  public var body: some View { Text(dictation.phase) }\n}\n";
    let _ = model;
    let root = package(
        "constructed",
        &[
            ("Package.bloom", MANIFEST),
            ("Sources/Settings/Dictation.bloom", model_without_init),
            ("Sources/Settings/Mic.bloom", &view.replace("import Sources\n\n", "")),
        ],
    );
    let out = build(&root, "Sources/Settings/Mic.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("new Dictation()"), "{}", out.code);
    assert!(!out.code.contains("import { type Dictation"), "{}", out.code);
}

/// `.onScreenFocus` / `.onScreenBlur` are the runtime's screen focus: the body each time the screen is in front, its cleanup each time it is not.
#[test]
fn a_screens_focus_effects_are_drawn() {
    let source = "public struct Home: View {\n  @State private var seen = 0\n  public var body: some View {\n    Text(\"home\")\n      .onScreenFocus { seen = 1 }\n      .onScreenBlur { seen = 2 }\n  }\n}\n";
    let root = package("focus", &[("Package.bloom", MANIFEST), ("Sources/Settings/Home.bloom", source)]);
    let out = build(&root, "Sources/Settings/Home.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert_eq!(out.code.matches("$screenFocus(").count(), 2, "{}", out.code);
    assert!(!out.code.contains("$effect("), "{}", out.code);
}

/// `.onScreenFocus(initial: false)` is the runtime's screen focus told to skip the first one: the body each time the screen is in
/// front again (a pop back to it, its tab chosen again, the page shown again), never at its first appearance.
#[test]
fn a_screens_focus_again_skips_the_first() {
    let source = "public struct Home: View {\n  @State private var seen = 0\n  public var body: some View {\n    Text(\"home\")\n      .onScreenFocus(initial: false) { seen += 1 }\n  }\n}\n";
    let root =
        package("focus_again", &[("Package.bloom", MANIFEST), ("Sources/Settings/Home.bloom", source)]);
    let out = build(&root, "Sources/Settings/Home.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert_eq!(out.code.matches("$screenFocus(").count(), 1, "{}", out.code);
    assert!(out.code.contains("}, false);"), "{}", out.code);
}

/// `.onScreenFocus(initial:)` takes a literal: what it is decides the effect.
#[test]
fn a_screens_focus_initial_is_a_literal() {
    let source = "public struct Home: View {\n  let again: Bool\n  @State private var seen = 0\n  public var body: some View {\n    Text(\"home\")\n      .onScreenFocus(initial: again) { seen += 1 }\n  }\n}\n";
    let root =
        package("focus_literal", &[("Package.bloom", MANIFEST), ("Sources/Settings/Home.bloom", source)]);
    let out = build(&root, "Sources/Settings/Home.bloom", &dom());
    assert!(
        out.diagnostics
            .iter()
            .any(|d| d.message.contains("`.onScreenFocus(initial:)` takes `true` or `false`")),
        "{:#?}",
        out.diagnostics
    );
}

/// A pill `Composer`'s files, suggestions and recording are drawn on the DOM (they were a B0960).
#[test]
fn a_pill_composers_states_are_drawn() {
    let source = "public struct Bar: View {\n  @State private var draft = \"\"\n  @State private var hits = 0\n  public var body: some View {\n    Composer($draft, { layout: \"pill\", expandOnFocus: true, leading: Text(\"+\"), attachments: [], onRemoveAttachment: { id in hits = 1 }, suggestions: [], onSelectSuggestion: { hint, index in hits = 2 }, recording: false, levels: [], onCancelRecording: { hits = 3 }, onStopRecording: { hits = 4 }, onSendRecording: { hits = 5 } })\n  }\n}\n";
    let root = package("pill", &[("Package.bloom", MANIFEST), ("Sources/Settings/Bar.bloom", source)]);
    let out = build(&root, "Sources/Settings/Bar.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("onSelectSuggestion"), "{}", out.code);
}

/// `Image.onLoad` hands its closure the picture's `{ width, height }`: a picture with no size of its
/// own is laid out at its own proportions from a state the closure writes.
#[test]
fn an_images_load_handler_reads_the_natural_size() {
    let source = "public struct Photo: View {\n  @State private var ratio: Double = 1\n  public var body: some View {\n    Image(\"photo.png\")\n      .onLoad { size in ratio = size.width / size.height }\n      .aspectRatio(ratio)\n  }\n}\n";
    let root =
        package("image_load", &[("Package.bloom", MANIFEST), ("Sources/Settings/Photo.bloom", source)]);
    let out = build(&root, "Sources/Settings/Photo.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$onLoad(Image(\"photo.png\"), (size) => {"), "{}", out.code);
    assert!(out.code.contains("size.width satisfies number"), "{}", out.code);
}

/// `.link(href)` is an anchor around the view, applied after the rest of its chain: whichever side of
/// `.link` a modifier is written, it reaches the view and not the anchor.
#[test]
fn a_link_wraps_the_chain_it_ends() {
    let source = "public struct Byline: View {\n  let href: String?\n  public var body: some View {\n    VStack {\n      Text(\"Pepe\").link(\"https://gemies.ai/@pepe\").foreground(.muted)\n      HStack { Text(\"2h\"); Text(\"ago\") }.padding(.md).link(href).onPress {}.background(.surface)\n      Text(\"top\").foreground(.muted).link(\"/top\")\n    }\n  }\n}\n";
    let root = package("link", &[("Package.bloom", MANIFEST), ("Sources/Settings/Byline.bloom", source)]);
    let out = build(&root, "Sources/Settings/Byline.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    // The link is the outermost call, the others inside it.
    assert!(
        out.code.contains("m$link(m$foreground(Text(\"Pepe\"), \"muted\"), \"https://gemies.ai/@pepe\")"),
        "{}",
        out.code
    );
    assert!(
        out.code.contains(
            "m$link(m$background(m$onPress(m$padding(HStack(Text(\"2h\"), Text(\"ago\")), \"md\"), $fn0), \"surface\"), $r(() => props.href))"
        ),
        "{}",
        out.code
    );
    // Already outermost: as written.
    assert!(out.code.contains("m$link(m$foreground(Text(\"top\"), \"muted\"), \"/top\")"), "{}", out.code);
    assert_eq!(out.code.matches("m$link(").count(), 3, "{}", out.code);
}

/// What a linked view says of itself to assistive technology is the link's: `.label`, `.hint` and `.accessibilityState` are applied to the
/// anchor, after the link, whichever side of `.link` they are written.
#[test]
fn a_links_label_and_state_describe_the_anchor() {
    let source = "public struct Row: View {\n  let href: String?\n  let selected: Bool\n  public var body: some View {\n    VStack {\n      Text(\"Home\").label(\"Home page\").accessibilityState(selected: selected).padding(.md).link(href).hint(\"Opens it\")\n    }\n  }\n}\n";
    let root = package("link_label", &[("Package.bloom", MANIFEST), ("Sources/Settings/Row.bloom", source)]);
    let out = build(&root, "Sources/Settings/Row.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    // The view keeps its padding; the anchor is described, in the order written.
    assert!(
        out.code.contains(
            "m$hint(m$accessibilityState(m$label(m$link(m$padding(Text(\"Home\"), \"md\"), $r(() => props.href)), \"Home page\"), { selected: $r(() => props.selected) }), \"Opens it\")"
        ),
        "{}",
        out.code
    );
}

/// A `Button` with a `.link` is the button on an anchor (`LinkButton`), which takes the address as its own option where it is
/// written: an anchor may not hold a `<button>`, so nothing wraps it. `.linkTone` is the plain button's link ink.
#[test]
fn a_link_on_a_button_is_the_button_on_an_anchor() {
    let source = "public struct Cta: View {\n  let site: String\n  public var body: some View {\n    VStack {\n      Button(\"Open\") {}.link(\"/open\").padding(.md)\n      Button(Icon(.link), Text(site)).style(.plain).linkTone(.primary).size(.sm).link(site)\n      Button(Text(site)).style(.plain).linkTone(.text)\n    }\n  }\n}\n";
    let root = package("link_button", &[("Package.bloom", MANIFEST), ("Sources/Settings/Cta.bloom", source)]);
    let out = build(&root, "Sources/Settings/Cta.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(
        out.code
            .contains("m$padding(m$link(m$onPress(LinkButton(Text(\"Open\")), $fn0), \"/open\"), \"md\")"),
        "{}",
        out.code
    );
    assert!(out.code.contains("m$link(m$size(m$linkTone(m$style(LinkButton("), "{}", out.code);
    assert!(
        out.code.contains("m$linkTone(m$style(Button("),
        "the button without a link stays a button: {}",
        out.code
    );
    assert!(!out.code.contains("m$link(m$padding("), "nothing wraps the button: {}", out.code);
}

/// `.animation(motion)`, `.animatesColors()` and `.delay()` are the runtime's transitions: a hover wash that fades in
/// over a motion. The rest of the motion family the runtime does not play yet stays B0960.
#[test]
fn a_hover_wash_plays_over_a_motion() {
    let source = "public struct Row: View {\n  @State private var hovered = false\n  @State private var seen = 0\n  public var body: some View {\n    HStack { Text(\"post\") }\n      .background(hovered ? .surface : .background)\n      .onHover({ hovered = true }, { hovered = false })\n      .animation(.dismiss)\n      .animatesColors()\n      .opacity(.half)\n      .animation(.fade, seen)\n      .delay(\"250\")\n  }\n}\n";
    let root = package("animation", &[("Package.bloom", MANIFEST), ("Sources/Settings/Row.bloom", source)]);
    let out = build(&root, "Sources/Settings/Row.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for call in ["m$animation(", "m$animatesColors(", "m$delay("] {
        assert!(out.code.contains(call), "{call}: {}", out.code);
    }
    assert!(out.code.contains("\"dismiss\"") && out.code.contains("\"250\""), "{}", out.code);
    // A gated motion's value is a getter: the runtime opens the motion when it changes.
    assert!(
        out.code.contains("m$animation(") && out.code.contains("\"fade\", $r(() => seen())"),
        "{}",
        out.code
    );

    // The rest of the motion family (a loop here; `.transition`, `.keyframes`, `.phases`, `.matchedGeometry`) is still named.
    let source = "public struct Fly: View {\n  public var body: some View {\n    Text(\"x\").repeatForever(.spin)\n  }\n}\n";
    let root =
        package("animation_loop", &[("Package.bloom", MANIFEST), ("Sources/Settings/Fly.bloom", source)]);
    let out = build(&root, "Sources/Settings/Fly.bloom", &dom());
    let codes: Vec<&str> = out.diagnostics.iter().map(|d| d.code).collect();
    assert_eq!(codes, ["B0960"], "{:#?}", out.diagnostics);
    assert!(out.diagnostics[0].message.contains("`.repeatForever`"), "{}", out.diagnostics[0].message);
}

/// A glyph's path is written in the module that draws it, once, and a name the table does not hold is still imported (never dropped).
#[test]
fn glyph_paths_travel_with_their_module() {
    assert!(bloom_lang::dom_runtime::glyph_path("GlyphMetaEditprism").is_some_and(|p| p.starts_with("\"M")));
    assert!(bloom_lang::dom_runtime::glyph_path("GlyphNoSuchGlyph").is_none());
}

/// The web ships only the glyphs a page draws: a module writes the paths of the glyphs it names (an outline and, for an action that is
/// on, its fill) and no other glyph of the set, and never imports the whole table.
#[test]
fn a_module_carries_only_the_glyphs_it_draws() {
    let source = "public struct Row: View {\n  public var body: some View {\n    HStack {\n      Icon(.heart)\n      Icon(.verifiedFill).label(\"Verified\")\n    }\n  }\n}\n";
    let root =
        package("glyphs_shaken", &[("Package.bloom", MANIFEST), ("Sources/Settings/Row.bloom", source)]);
    let out = build(&root, "Sources/Settings/Row.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    // A glyph a module draws is written in it once, as `const GlyphMetaHeartpano = "M…";`.
    let written = |glyph: &str| out.code.lines().any(|l| l.starts_with(&format!("const {glyph} = \"M")));
    for drawn in ["GlyphMetaHeartpano", "GlyphRemixVerifiedBadgeFill"] {
        assert!(written(drawn), "{drawn} is not written in the module: {}", out.code);
    }
    for other in ["GlyphMetaHeartpanoFill", "GlyphIosShare", "GlyphRemixVerifiedBadge"] {
        assert!(!written(other), "{other} travels with a module that does not draw it: {}", out.code);
    }
    assert!(
        !out.code.contains(bloom_lang::dom_runtime::GLYPHS),
        "the module imports the glyph table: {}",
        out.code
    );
}

/// `GroupedSectionCollapse(open) { rows }`: a grouped section's rows revealed and hidden in place, a DOM node (no B0960), as accounts'
/// activity opens an event's details under its row.
#[test]
fn a_grouped_section_collapse_is_drawn() {
    let source = r#"public struct Activity: View {
      @State var open: Bool = false
      var body: some View {
        GroupedSection {
          Group {
            GroupedSectionItem("Sign in").onPress { open = !open }
            GroupedSectionCollapse(open) {
              Text("Type")
              Text("Severity")
            }
            .id("details")
          }
        }
      }
    }"#;
    let root = package(
        "grouped-collapse",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/Activity.bloom", source)],
    );
    let out = build(&root, "Sources/Settings/Activity.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("GroupedSectionCollapse("), "{}", out.code);
}

/// A computed key lives on the enum's accessor. Reading a JS property directly
/// would key every row by undefined, retaining stale rows on the next page.
#[test]
fn virtual_list_keys_resolve_computed_properties_through_modifiers() {
    let source = r#"public enum MailLine: Identifiable {
      case message(String)
      case heading(String)
      public var id: String {
        switch self {
        case let .message(id): return id
        case let .heading(name): return "section-\(name)"
        }
      }
    }

    public struct MailList: View {
      let lines: [MailLine]
      var body: some View {
        VStack {
          VirtualList(lines, { entry in Text(entry.item.id) })
            .itemKey { line, _ in line.id }
          VirtualList(lines) { item in Text(item.id) }
            .spacing(.md)
            .itemType { line, _ in line.id }
            .itemKey({ line, index in "\(index)-\(line.id)" })
          VirtualList(lines.enumerated()) { i, item in Text(item.id) }
            .itemKey { line, _ in line.id }
        }
      }
    }"#;
    let out = compile(source, "MailList.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert_eq!(out.code.matches("MailLine$id(line)").count(), 4, "{}", out.code);
}
