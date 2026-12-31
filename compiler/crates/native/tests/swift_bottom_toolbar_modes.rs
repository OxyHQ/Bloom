//! The bottom toolbar's modes on SwiftUI (docs/toolbar-contract.md §10): `.bottomToolbar(mode)` asks the stack's one toolbar for a mode
//! (`.bloomBottomToolbar`), a screen's own bar (`.bottomToolbar(view, options)`) stands in the tabs' place unless `{ tabs: true }`, and the
//! runtime morphs one island (iOS 26's glass morph, matched geometry before), hides it under full-screen presentations and keeps no
//! `.replacesBottomBar`.

use std::path::PathBuf;

fn emit(tag: &str, source: &str) -> String {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR"))
        .join(format!("swift-bottom-toolbar-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Bar");
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bar\",\n  platforms: [.iOS(17)],\n  targets: [.module(\"Bar\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Bar.bloom"), source).expect("source");
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<&str> = problems.iter().map(|p| p.message.as_str()).collect();
    assert!(problems.is_empty(), "{problems:?}");
    files.into_iter().map(|f| f.text).collect()
}

fn runtime(file: &str) -> String {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/ios/Sources").join(file);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

#[test]
fn a_mode_is_asked_of_the_stacks_toolbar_not_drawn_as_a_bar_of_the_screen() {
    let text = emit(
        "mode",
        "public struct Reply: View {\n  @State private var draft = \"\"\n  let immersive: Bool\n  var body: some View {\n    \
         VStack { Text(\"Post\") }\n      \
         .bottomToolbar(BottomToolbarMode.reply(\"Reply\", text: draft, onText: { w in draft = w }).onSubmit { _ in draft = \"\" })\n  }\n}\n\
         public struct Reel: View {\n  let immersive: Bool\n  var body: some View {\n    \
         Text(\"Reel\").bottomToolbar(immersive ? BottomToolbarMode.hidden : BottomToolbarMode.docked)\n  }\n}\n",
    );
    assert!(text.contains(".bloomBottomToolbar(BottomToolbarMode.reply(\"Reply\", text: draft"), "{text}");
    assert!(
        text.contains(".bloomBottomToolbar(immersive ? BottomToolbarMode.hidden : BottomToolbarMode.docked)"),
        "{text}"
    );
    assert!(!text.contains("bloomScreenBottomToolbar"), "a mode drawn as the screen's own bar:\n{text}");
}

#[test]
fn the_toolbar_and_safe_area_share_swiftuis_insets_on_macos_too() {
    let code = emit(
        "insets",
        r#"public struct Footer: View {
        @Environment(\.safeAreaInsets) private var safe: EdgeInsets
        var body: some View {
          Text("Content").bottomToolbar(Text("Send").padding(.bottom, safe.bottom))
        }
    }"#,
    );
    assert!(code.contains("import typealias BloomUI.EdgeInsets"), "{code}");
    assert!(!code.contains("import struct SwiftUI.EdgeInsets"), "{code}");
}

#[test]
fn a_screens_own_bar_keeps_the_tabs_only_when_asked() {
    let text = emit(
        "own",
        "public struct Chat: View {\n  let keep: Bool\n  var body: some View {\n    VStack { Text(\"Chat\") }\n      \
         .bottomToolbar(Text(\"Composer\"), { placement: \"overlay\", tabs: true })\n  }\n}\n\
         public struct Compose: View {\n  let keep: Bool\n  var body: some View {\n    VStack { Text(\"Draft\") }\n      \
         .bottomToolbar(Text(\"Publish\"), { placement: \"inset\", tabs: keep })\n  }\n}\n\
         public struct Plain: View {\n  var body: some View {\n    VStack { Text(\"Draft\") }.bottomToolbar(Text(\"Publish\"), { placement: \"inset\" })\n  }\n}\n",
    );
    assert!(
        text.contains(".bloomScreenBottomToolbar(placement: .overlay, keyboard: .hide, tabs: true) {"),
        "{text}"
    );
    assert!(
        text.contains(".bloomScreenBottomToolbar(placement: .inset, keyboard: .hide, tabs: keep) {"),
        "{text}"
    );
    assert!(text.contains(".bloomScreenBottomToolbar(placement: .inset, keyboard: .hide) {"), "{text}");
}

/// A chain's own `.bottomToolbar(.hidden)` beside its own bar (a compose screen's Publish row) is written outside the bar, in either order:
/// the bar (`ScreenBottomToolbarDock`) steps aside only for a `.hidden` a view inside it declares, as Android's chrome and the DOM read it.
#[test]
fn a_chains_own_mode_is_written_outside_its_own_bar() {
    let text = emit(
        "beside",
        "public struct Compose: View {\n  var body: some View {\n    VStack { Text(\"Draft\") }\n      \
         .bottomToolbar(.hidden)\n      .padding(.md)\n      .bottomToolbar(Text(\"Publish\"), { placement: \"inset\" })\n  }\n}\n\
         public struct Write: View {\n  var body: some View {\n    VStack { Text(\"Draft\") }\n      \
         .bottomToolbar(Text(\"Publish\"), { placement: \"inset\" })\n      .bottomToolbar(.hidden)\n  }\n}\n",
    );
    for screen in ["struct Compose", "struct Write"] {
        let body = &text[text.find(screen).unwrap_or_else(|| panic!("{screen}:\n{text}"))..];
        let bar = body.find(".bloomScreenBottomToolbar(").expect("the bar");
        let mode = body
            .find(".bloomBottomToolbar(BottomToolbarMode.hidden)")
            .or_else(|| body.find(".bloomBottomToolbar(.hidden)"));
        let mode = mode.unwrap_or_else(|| panic!("the mode:\n{body}"));
        assert!(bar < mode, "{screen}'s own `.hidden` is inside its own bar:\n{body}");
    }
    // The other modifiers keep their place.
    assert!(text.contains(".bloomPadding("), "{text}");
}

#[test]
fn the_runtime_keeps_no_replaces_bottom_bar() {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/ios/Sources");
    let mut stack = vec![root];
    let mut found = Vec::new();
    while let Some(dir) = stack.pop() {
        for entry in std::fs::read_dir(&dir).expect("the iOS runtime").flatten() {
            let path = entry.path();
            if path.is_dir() {
                stack.push(path);
            } else if path.extension().is_some_and(|e| e == "swift")
                && std::fs::read_to_string(&path).is_ok_and(|t| t.contains("ReplacesBottomBar"))
            {
                found.push(path.display().to_string());
            }
        }
    }
    assert!(
        found.is_empty(),
        "`.replacesBottomBar` is folded into `.bottomToolbar(view, options)`: {found:?}"
    );
}

#[test]
fn one_island_morphs_on_the_systems_glass_and_on_matched_geometry_before() {
    let modes = runtime("BloomUI/Nodes/BottomToolbarModes.swift");
    for expected in [
        "GlassEffectContainer(spacing:",
        "glassEffectID(id, in: namespace)",
        "matchedGeometryEffect(id: id, in: namespace)",
        "if #available(iOS 26.0, macOS 26.0, *)",
        // The bar's motion, and none under Reduce Motion.
        "Animation.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.25)",
        "reduceMotion ? nil : BottomToolbarMetrics.motion",
        // The screen in front speaks (every screen of a stack publishes one), and the toolbar gives its live room back.
        "if next.depth > value.depth",
        "public var bloomBottomToolbarInset: Double",
        ".safeAreaPadding(.bottom, CGFloat(layout.pageInset))",
    ] {
        assert!(modes.contains(expected), "BottomToolbarModes.swift lacks `{expected}`");
    }
    // Flow, one glass, one Button: no spacer boxes, stacking or placement by coordinates, and no paint of its own.
    for refused in ["Spacer(", ".zIndex(", ".position(", ".shadow(", "Color(red:", "Color(white:"] {
        assert!(!modes.contains(refused), "BottomToolbarModes.swift uses `{refused}`");
    }
    let navigation = runtime("BloomUI/Nodes/Navigation.swift");
    assert!(navigation.contains("BottomToolbarHost("), "the stack does not own the toolbar");
    assert!(navigation.contains(".bloomBottomToolbarDepth(depth)"), "pushed screens are not ranked");
    assert!(!navigation.contains("Color.clear.frame(height"), "a spacer box makes the tab bar's room");
}

#[test]
fn full_screen_presentations_cover_the_toolbar() {
    for (file, expected) in [
        ("BloomUI/Material/GestureModifiers.swift", ".bloomCoversBottomToolbar(isPresented.wrappedValue)"),
        ("BloomUI/Material/Sheet.swift", ".bloomCoversBottomToolbar(isPresented)"),
        ("BloomUI/Nodes/Video.swift", ".bloomCoversBottomToolbar(fullscreen)"),
    ] {
        assert!(runtime(file).contains(expected), "{file} does not hide the bottom toolbar while it is up");
    }
}

#[test]
fn the_stdlib_mode_has_its_swift_twin() {
    let navigation = runtime("Bloom/Navigation.swift");
    for expected in [
        "public enum BottomToolbarKind",
        "public struct BottomToolbarAction",
        "public struct BottomToolbarMode",
        "public static func search(_ prompt: String, text: String, onText:",
        "public static func reply(_ placeholder: String, text: String, onText:",
        "public func avatar(_ picture: DestinationAvatar?) -> BottomToolbarMode",
        "public func action(_ icon: String, _ label: String, _ press:",
        "public func onSubmit(",
        "public func onExpand(",
        "public func sending(_ busy: Bool) -> BottomToolbarMode",
    ] {
        assert!(navigation.contains(expected), "Bloom/Navigation.swift lacks `{expected}`");
    }
}

/// `.stepsAsideForFullScreen()` (an `AppShell` corner): BloomUI's modifier, which reads the stack's channel (`BloomFullScreenChannel`).
#[test]
fn a_shells_layer_steps_aside_for_a_full_screen_route() {
    let text = emit(
        "corner",
        "public struct Corner: View {\n  var body: some View {\n    Text(\"Scan to get the app\").stepsAsideForFullScreen()\n  }\n}\n",
    );
    assert!(text.contains(".bloomStepsAsideForFullScreen()"), "{text}");
    let modes = runtime("BloomUI/Nodes/BottomToolbarModes.swift");
    assert!(modes.contains("public func bloomStepsAsideForFullScreen() -> some View"));
    assert!(modes.contains("BloomFullScreenChannel.shared.asksNone = now"));
}

/// `.rootToolbarLeading { … }` (`AppShell(menuButton: true)`'s menu button): BloomUI's modifier, accepted on iOS and not drawn yet (iOS is paused).
#[test]
fn a_root_toolbar_leading_is_accepted() {
    let text = emit(
        "root-leading",
        "public struct Shell: View {\n  let menu: Bool\n  var body: some View {\n    VStack {\n      Text(\"main\")\n      VStack { Text(\"player\") }.rootToolbarLeading(none)\n    }\n    .rootToolbarLeading(menu ? { Text(\"menu\") } : none)\n  }\n}\n",
    );
    assert!(text.contains(".bloomRootToolbarLeading("), "{text}");
    let modifiers = runtime("BloomUI/Modifiers.swift");
    assert!(modifiers.contains(
        "public func bloomRootToolbarLeading<Leading: View>(_ leading: @escaping () -> Leading) -> some View"
    ));
    assert!(modifiers.contains("public func bloomRootToolbarLeading(_ none: Never?) -> some View"));
}

#[test]
fn a_trays_trailing_body_precedes_its_named_toolbar_builders() {
    let out = emit(
        "tray-content",
        r#"public struct Tray: View {
  public let content: View
  public let header: () -> View
  public let footer: () -> View
  public var body: some View { VStack { header(); content; footer() } }
}

public struct Gallery: View {
  public var body: some View {
    Tray(header: { Text("Photos") }, footer: { Text("Search") }) { Text("Grid") }
  }
}
"#,
    );
    let call = out.split("Tray(").nth(1).expect("tray call");
    assert!(call.find("content:").unwrap() < call.find("header:").unwrap(), "{out}");
    assert!(call.find("header:").unwrap() < call.find("footer:").unwrap(), "{out}");
}

#[test]
fn the_message_menu_keeps_its_bindings_and_each_bubble_owns_its_anchor() {
    let out = emit(
        "message-menu",
        r#"
struct MessageMenuAction {
  let label: String
  let icon: Glyph
  var hidden: Bool = false
  var destructive: Bool = false
  var startsGroup: Bool = false
  let onPress: () -> Void
}
struct Message: View {
  let mine: Bool
  let react: (String) -> Void
  let respond: () -> Void
  @State private var menu = false
  var body: some View {
    let actions = [MessageMenuAction(label: "Reply", icon: .replyLine, onPress: respond)]
    VStack {
      MessageContextMenu(Text("Bubble"), actions, { label: "Message", mine: mine, reactions: ["❤️", "👍"], onReact: react })
        .presented($menu)
        .anchor(mine ? .bottomTrailing : .bottomLeading)
        .scale(.swell)
      Text("Unrelated").scale(.swell)
    }.screenScroll(.content)
  }
}"#,
    );
    assert!(
        out.contains("MessageContextMenu(") && out.contains("BloomMessageAction(label: $0.label"),
        "{out}"
    );
    assert!(out.contains("$0.onReact = react") && out.contains(".presented($menu)"), "{out}");
    assert!(out.contains(".bloomScreenScroll(.content)"), "{out}");
    assert!(out.contains(".bloomScale(.swell, anchor: mine ? .bottomTrailing : .bottomLeading)"), "{out}");
    assert!(out.contains(".bloomScale(.swell)"), "{out}");
    assert!(!out.contains(".bloomAnchor("), "{out}");
}

#[test]
fn an_optional_slot_draws_its_content_but_can_also_be_forwarded() {
    let text = emit(
        "optional",
        r#"
let grid = defineTokens({ space: { edge: 40 } })
public struct Slot: View {
  public var bar: ((Bool) -> View)? = none
  public var body: some View { Text("Page") }
}
public struct Forward: View {
  public var bar: ((Bool) -> View)? = none
  public var body: some View { Slot(bar: bar) }
}
public struct Panel: View {
  public var body: some View {
    Forward(bar: { wide in
      Text("Items").padding(.horizontal, wide ? grid.space.edge : .md).frame(width: .full)
    }).topToolbar(TopToolbar("Items").safeArea(true))
  }
}
"#,
    );
    assert!(text.contains("Slot(bar: bar)"), "{text}");
    assert!(
        text.contains(".bloomPadding(.horizontal, wide ? Tokens.Length(resolving: grid.space.edge) : .md)"),
        "{text}"
    );
    assert!(text.contains(".bloomFrame(width: .full)"), "{text}");
    assert!(text.contains(".safeArea(true)"), "{text}");
}
