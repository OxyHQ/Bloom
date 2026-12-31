//! The modifiers Mention's DOM build found missing (G15): each was B0960 ("the DOM renderer does not draw
//! `.name` yet") and is now the runtime's `m$name`.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("Settings"),
  ]
)
"#;

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-mention-modifiers").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn dom() -> Options {
    Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() }
}

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root = package(name, &[("Package.bloom", MANIFEST), ("Sources/Settings/View.bloom", source)]);
    let path = root.join("Sources/Settings/View.bloom");
    compile(&std::fs::read_to_string(&path).unwrap(), &path.to_string_lossy(), &dom())
}

fn view(body: &str) -> String {
    format!("public struct Sample: View {{\n  public var body: some View {{\n    {body}\n  }}\n}}\n")
}

#[test]
fn a_texts_line_slant_and_shadow_are_drawn() {
    let out = build(
        "text",
        &view(
            "VStack {\n      Text(\"terms\").underline().italic().strikethrough()\n      Text(\"cap\").textShadow(\"0 1px 3px rgb(0 0 0 / 0.8)\")\n    }",
        ),
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for call in ["m$underline(", "m$italic(", "m$strikethrough(", "m$textShadow("] {
        assert!(out.code.contains(call), "{call}: {}", out.code);
    }
}

#[test]
fn a_wrapping_stacks_gaps_and_a_pinned_view_are_drawn() {
    let out = build(
        "layout",
        &view(
            "VStack {\n      HStack { Text(\"a\") }.wrap().horizontalSpacing(.lg).verticalSpacing(.xs)\n      VStack { Text(\"pin\") }.position({ top: \"none\", leading: \"none\" })\n      VStack { Text(\"pin2\") }.position(right: .lg, top: .md)\n    }",
        ),
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$verticalSpacing(m$horizontalSpacing("), "{}", out.code);
    assert!(
        out.code.contains("m$position(VStack(Text(\"pin\")), { top: \"none\", leading: \"none\" })"),
        "{}",
        out.code
    );
    assert!(out.code.contains("{ right: \"lg\", top: \"md\" }"), "{}", out.code);
}

#[test]
fn the_press_modifiers_are_drawn() {
    let out = build(
        "press",
        &view(
            "VStack {\n      VStack { Text(\"x\") }.onPress { }.pressFade(\"70\").cursor(.pointer).onDoubleTap { }.accessibilityAction(\"Refresh\") { }\n      Button(\"Go\").tint(.neutral).inverted()\n    }",
        ),
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for call in ["m$pressFade(", "m$cursor(", "m$onDoubleTap(", "m$accessibilityAction(", "m$inverted("] {
        assert!(out.code.contains(call), "{call}: {}", out.code);
    }
}

/// `IconCircle`, `ButtonGroup` and `ListItem` (with its `.prefix`, `.content`, `.supporting`, `.trailing`) are DOM nodes.
#[test]
fn the_row_nodes_are_drawn() {
    let out = build(
        "rows",
        &view(
            "VStack {\n      IconCircle(.rocket2).frame(width: \"4xl\", height: \"4xl\").corner(\"10\")\n      ButtonGroup { Button(\"Edit\").onPress { } }\n      ListItem(\"Nate\").supporting(\"@nate\").prefix(Text(\"P\")).trailing(Text(\"T\")).density(.compact).onPress { }\n      ListItem(\"x\").content(Text(\"own\"))\n    }",
        ),
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for call in [
        "IconCircle(",
        "ButtonGroup(",
        "ListItem(",
        "m$supporting(",
        "m$prefix(",
        "m$trailing(",
        "m$content(",
        "m$density(",
    ] {
        assert!(out.code.contains(call), "{call}: {}", out.code);
    }
}

/// The post row's pieces (Mention's G15): `@Environment(\.pathname)`, `.link`, an action bar whose actions draw their filled glyph while active, and a text
/// of a list the view reads (`Text(..runs.map { … })`, a region: a getter cannot be spread).
#[test]
fn the_post_rows_pieces_are_drawn() {
    let source = "public struct Row: View {\n  @Environment(\\.pathname) private var pathname\n  @State private var runs = [\"a\", \"b\"]\n  let tags = [\"x\"]\n  public var body: some View {\n    VStack {\n      Text(pathname)\n      Text(..runs.map { r in Text(r) })\n      Text(..tags.map { t in Text(t) })\n      Text(\"terms\").link(\"https://oxy.so\")\n      ActionBar { Action(.like, \"Like\").count(3).active(true) }.trailing { Action(.share, \"Share\") }.countFormat(compact)\n    }\n  }\n}\nfunc compact(_ n: Int) -> String { \"\\(n)\" }\n";
    let out = build("row", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("const pathname = $pathname();"), "{}", out.code);
    assert!(out.code.contains("Text($nodes($r(() => runs().map("), "{}", out.code);
    assert!(out.code.contains("Text(...tags.map("), "{}", out.code);
    assert!(out.code.contains("m$link(Text(\"terms\"), \"https://oxy.so\")"), "{}", out.code);
    assert!(
        out.code.contains("m$activeIcon(Action(GlyphMetaThreadsLike, \"Like\"), GlyphMetaThreadsLikeFill)"),
        "{}",
        out.code
    );
    assert!(out.code.contains("m$countFormat(m$trailing(ActionBar("), "{}", out.code);
}

/// `.when(.lg) { v in … }`: a variant under a breakpoint, a platform or the app's own boolean is the runtime's `m$when`,
/// its chain the recorder's methods (`v.frame({ width: "640" })`), not modifiers of a node.
#[test]
fn a_variant_under_a_width_is_drawn() {
    let source = "public struct Shell: View {\n  @State private var on = false\n  public var body: some View {\n    HStack {\n      VStack { Text(\"side\") }.frame(width: \"260\").when(.lg) { v in v.hidden() }\n      VStack { Text(\"main\") }.when(.xl) { v in v.frame(width: \"640\").padding(.horizontal, .lg) }\n      Text(\"flag\").when(on) { v in v.opacity(.half) }\n    }\n  }\n}\n";
    let out = build("when", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("\"lg\", (v) => v.hidden())"), "{}", out.code);
    assert!(
        out.code.contains("\"xl\", (v) => v.frame({ width: \"640\" }).padding(\"horizontal\", \"lg\"))"),
        "{}",
        out.code
    );
    assert!(out.code.contains("(v) => v.opacity(\"half\"))"), "{}", out.code);
    assert!(!out.code.contains("m$hidden(v)"), "{}", out.code);
}

/// A state is drawn too: the variant is the runtime's, under the state's name.
#[test]
fn a_variant_under_a_state_is_drawn() {
    let source = view("Text(\"x\").when(.hovered) { v in v.opacity(.half) }");
    let out = build("when-state", &source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("\"hovered\", (v) => v.opacity(\"half\"))"), "{}", out.code);
}

/// `over: 0...120` is the record the runtime reads (`{ lowerBound, upperBound }`), and the values stay as written.
#[test]
fn a_view_that_follows_the_scroll_is_drawn() {
    let out = build("linked", &view("Text(\"avatar\").scrollLinked(over: 0...120, scale: 0.45, y: 16)"));
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(
        out.code.contains("{ over: { lowerBound: 0, upperBound: 120 }, scale: 0.45, y: 16 }"),
        "{}",
        out.code
    );
}

/// A glyph named by token (`.link`) and the same glyph the file imports itself (`Icon(.link)`) are one declaration: a module that
/// declares a name twice is a SyntaxError for `bloom dev web`'s ES modules, which a bundler forgives. It is the glyph's path, written
/// in the module (`const GlyphLink = "…"`), never an import of the table: the bundler keeps it with the views that draw it.
#[test]
fn a_glyph_is_imported_once() {
    let source = "public struct Sample: View {\n  public var body: some View {\n    let g: Glyph = .link\n    VStack { Icon(.link); Icon(g) }\n  }\n}\n";
    let out = build("glyph-once", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let declared = out.code.lines().filter(|l| l.starts_with("const GlyphLink = \"M")).count();
    assert_eq!(declared, 1, "{}", out.code);
    assert!(!out.code.lines().any(|l| l.starts_with("import") && l.contains("GlyphLink")), "{}", out.code);
}

/// `Video(url:poster:)` with `.muted()`, `.loops()` and `.autoplay()` (Mention's feed) is the runtime's `Video` and its own modifiers.
#[test]
fn a_video_is_drawn() {
    let out = build(
        "video",
        &view(
            "Video(url: URL.parse(\"https://x/a.mp4\")!, poster: URL.parse(\"https://x/p.jpg\")).muted().loops().autoplay()",
        ),
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for part in ["m$autoplay(", "m$loops(", "m$muted(", "Video("] {
        assert!(out.code.contains(part), "{part}: {}", out.code);
    }
}

/// A view whose props all have a default is drawn with `()`: its function takes `{}` when it is given nothing, never `undefined`
/// (`Cannot read properties of undefined (reading 'showBorder')`).
#[test]
fn a_view_with_every_prop_defaulted_takes_nothing() {
    let source = "struct Skeleton: View {\n  var showBorder: Bool = true\n  var body: some View { Text(\"x\") }\n}\n\npublic struct Sample: View {\n  public var body: some View { Skeleton() }\n}\n";
    let out = build("defaults", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("props: SkeletonProps = {}"), "{}", out.code);
}

/// `if let extra = extra` of a `View?` prop reads the prop once: a view is built each time its prop is read, so a second read would build one that is never drawn (its
/// navigators and effects alive).
#[test]
fn an_optional_view_prop_is_read_once() {
    let source = "struct Slot: View {\n  var extra: View? = none\n  func slot() -> View {\n    if let extra { VStack { extra.grow() } } else { Text(\"x\") }\n  }\n  var body: some View { slot() }\n}\n\npublic struct Sample: View {\n  public var body: some View { Slot(extra: Text(\"y\")) }\n}\n";
    let out = build("view-prop-once", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert_eq!(out.code.matches("props.extra").count(), 1, "{}", out.code);
}

/// Asking if a pane is present must not construct it, run its tasks or mount a dialog.
/// A truly optional value can still become absent, even if the argument was supplied.
#[test]
fn presence_of_a_concrete_view_does_not_draw_the_slot() {
    let source = r#"
struct Slot: View {
  var extra: View? = none
  var body: some View {
    VStack {
      if extra != none { Text("Present") }
      if none == extra { Text("Absent") }
      if let extra { extra }
    }
  }
}
public struct Sample: View {
  var replacement: View? = none
  public var body: some View {
    VStack {
      Slot(extra: Text("Concrete"))
      Slot(extra: replacement)
      Slot()
    }
  }
}
"#;
    let out = build("view-prop-presence", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert_eq!(out.code.matches("$has$extra: true").count(), 1, "{}", out.code);
    assert!(out.code.contains("props.$has$extra || props.extra != null"), "{}", out.code);
    assert!(out.code.contains("!props.$has$extra && props.extra == null"), "{}", out.code);
}

/// Rendering a column should depend on its visibility, not on every dimension
/// read by a predicate that still returns true.
#[test]
fn a_guarded_view_slot_is_retained_while_its_guard_stays_true() {
    let source = r#"
public struct Slot: View {
  var extra: View? = none
  var narrow: Bool = false
  var body: some View {
    VStack {
      if narrow, let extra { extra }
    }
  }
}
"#;
    let out = build("view-prop-guard", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert_eq!(out.code.matches("props.extra").count(), 1, "{}", out.code);
    let slot = out.code.lines().find(|line| line.contains("props.extra")).expect("slot builder");
    assert!(slot.contains("$derive(") && !slot.contains("props.narrow"), "{}", out.code);
    assert!(
        out.code.lines().any(|line| line.contains("$derive(") && line.contains("props.narrow")),
        "{}",
        out.code
    );
}

/// A page is current even when it has a local navigation action and no URL.
#[test]
fn a_navigation_landmark_can_name_its_current_destination() {
    let out = build(
        "current-page",
        &view("VStack { Button(\"Home\").accessibilityState(current: true) }.role(.navigation)"),
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$role(") && out.code.contains("\"navigation\""), "{}", out.code);
    assert!(out.code.contains("current: true"), "{}", out.code);
}

/// `SVGIcon`: a vector mark (Mention's brand) of path data in a view box, tinted by `.foreground`.
#[test]
fn a_vector_mark_is_drawn() {
    let out = build(
        "svg-icon",
        &view("SVGIcon(\"M0 0H10V4Z\", \"0 0 10 4\").foreground(.primary).frame(height: \"3xl\")"),
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("SVGIcon(\"M0 0H10V4Z\", \"0 0 10 4\")"), "{}", out.code);
    assert!(out.code.contains("m$foreground("), "{}", out.code);
}

/// `.mouseDrags(false)`: a row that swipes under a finger leaves a mouse its click (`gestures.ts`' `m$mouseDrags`).
#[test]
fn a_drag_a_mouse_never_starts_is_drawn() {
    let source = "public struct Sample: View {\n  @State var x: Double = 0\n  public var body: some View {\n    Text(\"row\").drag(.horizontal) { d in x = d.x }.mouseDrags(false)\n  }\n}\n";
    let out = build("mouse-drags", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$mouseDrags("), "{}", out.code);
    assert!(out.code.contains(", false)"), "{}", out.code);
}

#[test]
fn a_drag_a_pinch_and_a_double_taps_point_are_drawn_and_typed() {
    let source = "public struct Sample: View {\n  @State var x: Double = 0\n  @State var zoom: Double = 1\n  public var body: some View {\n    VStack {\n      Text(\"card\").drag(.horizontal) { d in x = d.x }.onDragEnded { d in x = d.velocityX.rounded() }\n      Text(\"photo\").pinch { p in zoom = p.scale }.onPinchEnded { p in zoom = p.velocity }\n      Text(\"reel\").onDoubleTap { point in x = point.y }\n    }\n  }\n}\n";
    let out = build("gestures", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for call in
        ["m$drag(", "\"horizontal\"", "m$onDragEnded(", "m$pinch(", "m$onPinchEnded(", "m$onDoubleTap("]
    {
        assert!(out.code.contains(call), "{call}: {}", out.code);
    }
    // The labelled tuples are arrays at run time: `d.velocityX` is `d[2]`, `p.velocity` is `p[1]`, `point.y` is `point[1]`.
    for read in ["d[0]", "d[2]", "p[0]", "p[1]", "point[1]"] {
        assert!(out.code.contains(read), "{read}: {}", out.code);
    }
}

#[test]
fn a_drags_axis_is_one_of_the_axis_tokens() {
    let source = "public struct Sample: View {\n  public var body: some View {\n    Text(\"card\").drag(.sideways) { d in }\n  }\n}\n";
    let out = build("gesture-axis", source);
    assert!(
        out.diagnostics.iter().any(|d| d.message.contains("sideways") || d.code == "B0502"),
        "{:#?}",
        out.diagnostics
    );
}

#[test]
fn whether_a_view_is_on_screen_is_drawn_with_its_threshold() {
    let source = "public struct Sample: View {\n  @State var seen = false\n  public var body: some View {\n    VStack {\n      Text(\"post\").onVisible { visible in seen = visible }\n      Text(\"reel\").onVisible(0.6) { visible in seen = !visible }\n    }\n  }\n}\n";
    let out = build("visible", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$onVisible("), "{}", out.code);
    assert!(out.code.contains("0.6"), "{}", out.code);
    let wrong = build(
        "visible-threshold",
        "public struct Sample: View {\n  public var body: some View {\n    Text(\"x\").onVisible(\"half\") { visible in }\n  }\n}\n",
    );
    assert!(!wrong.diagnostics.is_empty(), "a threshold is a number");
}

#[test]
fn a_views_help_is_drawn_and_is_words() {
    let source = "public struct Sample: View {\n  var saved: Bool = false\n  public var body: some View {\n    VStack {\n      Text(\"share\").help(\"Share this post\")\n      Text(\"save\").help(saved ? \"Remove\" : none)\n    }\n  }\n}\n";
    let out = build("help", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$help("), "{}", out.code);
    let wrong = build(
        "help-number",
        "public struct Sample: View {\n  public var body: some View {\n    Text(\"x\").help(3)\n  }\n}\n",
    );
    assert!(!wrong.diagnostics.is_empty(), "help is words");
}

/// `.glyphBadge(badge, selected)`: the bottom bar's mark on any glyph (a sidebar row's), a `TabBadge` or `none`, and whether the glyph sits on
/// the accent's fill; anything else is a mismatch.
#[test]
fn a_glyph_badge_is_drawn_and_is_a_tab_badge() {
    let source = "public struct Sample: View {\n  var unread: Int = 0\n  var selected: Bool = false\n  public var body: some View {\n    VStack {\n      Text(\"a\").glyphBadge(unread > 0 ? TabBadge.count(unread) : none, selected)\n      Text(\"b\").glyphBadge(TabBadge.dot)\n    }\n  }\n}\n";
    let out = build("glyph-badge", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$glyphBadge(Text(\"a\"), "), "{}", out.code);
    assert!(out.code.contains("m$glyphBadge(Text(\"b\"), TabBadge$$get$dot()"), "{}", out.code);
    let wrong = build(
        "glyph-badge-words",
        "public struct Sample: View {\n  public var body: some View {\n    VStack {\n      Text(\"x\").glyphBadge(\"3\")\n      Text(\"y\").glyphBadge(TabBadge.dot, \"no\")\n    }\n  }\n}\n",
    );
    let codes: Vec<&str> = wrong.diagnostics.iter().map(|d| d.code).collect();
    assert_eq!(
        codes,
        ["B0201", "B0201"],
        "a glyph badge is a TabBadge, and whether it is selected a Bool: {:#?}",
        wrong.diagnostics
    );
}

#[test]
fn a_letter_spacing_is_a_token_or_points() {
    let source = "public struct Sample: View {\n  let spread: Double\n  public var body: some View {\n    VStack {\n      Text(\"a\").tracking(.wide)\n      Text(\"b\").tracking(0.5)\n      Text(\"c\").tracking(spread)\n    }\n  }\n}\n";
    let out = build("tracking", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for call in ["m$tracking(", "\"wide\"", "0.5"] {
        assert!(out.code.contains(call), "{call}: {}", out.code);
    }
    let wrong = build(
        "tracking-word",
        "public struct Sample: View {\n  public var body: some View {\n    Text(\"x\").tracking(\"loose\")\n  }\n}\n",
    );
    assert!(!wrong.diagnostics.is_empty(), "a tracking is a token or a number");
}

#[test]
fn a_flex_weight_is_a_number_beside_the_tokens() {
    let source = "public struct Sample: View {\n  let share: Double\n  public var body: some View {\n    HStack {\n      Text(\"main\").flex(2)\n      Text(\"aside\").flex(1)\n      Text(\"computed\").flex(share)\n      Text(\"fixed\").flex(.none)\n    }\n  }\n}\n";
    let out = build("flex-weights", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for call in ["m$flex(", ", 2)", "\"none\""] {
        assert!(out.code.contains(call), "{call}: {}", out.code);
    }
}

#[test]
fn an_accordion_is_drawn() {
    let source = "public struct Sample: View {\n  @State var open: String = \"ship\"\n  public var body: some View {\n    Accordion($open) {\n      AccordionItem(\"ship\") {\n        AccordionTrigger(\"Shipping\")\n        AccordionContent { Text(\"Two days\") }\n      }\n      AccordionItem(\"pay\") {\n        AccordionTrigger(\"Payment\")\n        AccordionContent { Text(\"Cards\") }\n      }.disabled(true)\n    }\n  }\n}\n";
    let out = build("accordion", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for call in ["Accordion(", "AccordionItem(", "AccordionTrigger(", "AccordionContent("] {
        assert!(out.code.contains(call), "{call}: {}", out.code);
    }
}

/// `.cutout(diameter:…)`: a circle cut out of the view at a declared place, its scroll link the record `.scrollLinked`'s is;
/// a rounded box takes `width:`, `height:` and `corner:`; every field is a number.
#[test]
fn a_cutout_is_drawn_with_its_declared_geometry() {
    let source = "public struct Sample: View {\n  var at: Double = 61.0\n  public var body: some View {\n    VStack {\n      Text(\"ring\").cutout(diameter: 77)\n      Text(\"band\").cutout(diameter: 90, x: at, y: 170, over: 0...120, scale: 0.45, dy: 16)\n    }\n  }\n}\n";
    let out = build("cutout", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$cutout("), "{}", out.code);
    assert!(out.code.contains("{ diameter: 77 }"), "{}", out.code);
    assert!(
        out.code.contains("over: { lowerBound: 0, upperBound: 120 }, scale: 0.45, dy: 16 }"),
        "{}",
        out.code
    );
    // A rounded box, a capsule without a corner: the record names its own size.
    let pill = build("cutout-box", &view("Text(\"pill\").cutout(width: 36.5, height: 21, corner: 6, y: 80)"));
    assert!(pill.diagnostics.is_empty(), "{:#?}", pill.diagnostics);
    assert!(pill.code.contains("{ width: 36.5, height: 21, corner: 6, y: 80 }"), "{}", pill.code);
    let wrong = build("cutout-words", &view("Text(\"x\").cutout(diameter: \"wide\")"));
    assert!(!wrong.diagnostics.is_empty(), "a diameter is a number");
}

/// `Icon(.liveRoom)` and `Icon(.liveRoomFill)` (Mention's Live Rooms: a speech bubble with three sound bars, its outline and its fill) are
/// glyphs of Bloom's own set, so they theme and size as every icon does; a tab or an action named `.liveRoom` selects as the fill.
#[test]
fn the_live_room_glyphs_are_bloom_s_own() {
    let out = build(
        "live-room",
        &view(
            "HStack {\n      Icon(.liveRoom).size(.lg)\n      Icon(.liveRoomFill)\n      ActionBar { Action(.liveRoom, \"Rooms\").active(true) }\n    }",
        ),
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("Icon(GlyphLiveRoom)"), "{}", out.code);
    assert!(out.code.contains("Icon(GlyphLiveRoomFill)"), "{}", out.code);
    assert!(
        out.code.contains("m$activeIcon(Action(GlyphLiveRoom, \"Rooms\"), GlyphLiveRoomFill)"),
        "{}",
        out.code
    );
}

/// `Icon(.faircoin)` and `Icon(.faircoinFill)` (FairCoin's ⊜, CIRCLED EQUALS: a ring and two bars, and a disc with the bars cut out) are
/// glyphs of Bloom's own set, so they theme and size as every icon does; a tab or an action named `.faircoin` selects as the fill.
#[test]
fn the_faircoin_glyphs_are_bloom_s_own() {
    let out = build(
        "faircoin",
        &view(
            "HStack {\n      Icon(.faircoin).size(.lg)\n      Icon(.faircoinFill)\n      ActionBar { Action(.faircoin, \"FAIR\").active(true) }\n    }",
        ),
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("Icon(GlyphFaircoin)"), "{}", out.code);
    assert!(out.code.contains("Icon(GlyphFaircoinFill)"), "{}", out.code);
    assert!(
        out.code.contains("m$activeIcon(Action(GlyphFaircoin, \"FAIR\"), GlyphFaircoinFill)"),
        "{}",
        out.code
    );
}

/// `@Environment(\.scrollToTop)`: the screen's stack's action, read where the view is built (`scrollToTopAction()`), called as a function.
#[test]
fn the_scroll_to_top_action_is_the_stacks() {
    let source = "public struct Mark: View {\n  @Environment(\\.scrollToTop) private var scrollToTop\n  public var body: some View {\n    Text(\"mark\").onDoubleTap { scrollToTop() }\n  }\n}\n";
    let out = build("scrolltotop", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("scrollToTopAction()"), "{}", out.code);
}

/// `@Environment(\.scrollTo)`: its sibling, the same stack's (`scrollToAction()`), called with the row's id and answering whether a list holds it;
/// given anything but a `String` id it is an error.
#[test]
fn the_scroll_to_action_is_the_stacks_and_takes_a_row_id() {
    let source = "public struct Thread: View {\n  let opening: String\n  @Environment(\\.scrollTo) private var scrollTo\n  @State private var placed = false\n  public var body: some View {\n    Text(\"thread\").onPress { placed = scrollTo(opening) }\n  }\n}\n";
    let out = build("scrollto", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("const scrollTo = scrollToAction();"), "{}", out.code);
    assert!(out.code.contains("setPlaced(scrollTo(props.opening))"), "{}", out.code);
    let wrong = "public struct Thread: View {\n  @Environment(\\.scrollTo) private var scrollTo\n  public var body: some View {\n    Text(\"thread\").onPress { scrollTo(42) }\n  }\n}\n";
    let out = build("scrolltowrong", wrong);
    assert!(!out.diagnostics.is_empty(), "an Int id is not a row's id: {}", out.code);
}
