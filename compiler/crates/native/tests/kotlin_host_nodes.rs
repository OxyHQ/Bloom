//! The nodes the Gemies native app found missing in the Kotlin backend (its `docs/native-migration.md`, gaps 63 to 67).
//! `tests/host-nodes` is the app they are written in; scripts/host-nodes-device.mjs runs it on an emulator.

mod scratch;

fn emitted() -> String {
    let root = scratch::fixture("host-nodes");
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    files.iter().map(|file| file.text.as_str()).collect()
}

/// `Checkbox(binding, "label")` is a node of the runtime, with its description, its indeterminate state and `.readOnly()`.
#[test]
fn a_checkbox_is_a_node_with_its_label_and_states() {
    let text = emitted();
    assert!(text.contains("Checkbox(Binding({ agreed }, { value -> "), "{text}");
    assert!(text.contains("}), \"I agree\""), "{text}");
    assert!(text.contains("description = \"The terms\""), "{text}");
    assert!(text.contains("indeterminate = true"), "{text}");
    assert!(text.contains("size = ControlSize.lg, tint = Tone.success"), "{text}");
    assert!(text.contains("readOnly = true"), "{text}");
}

/// `.underlay(view)` is the screen's layer behind everything (`ScreenChrome`'s `underlay`), not a modifier of the view it follows
/// (`Unresolved reference 'bloomUnderlay'`).
#[test]
fn an_underlay_is_the_screens_layer() {
    let text = emitted();
    assert!(text.contains("underlay = {"), "{text}");
    assert!(!text.contains("bloomUnderlay"), "{text}");
}

/// `ContextMenu(view, Item(…), …)` is a node of the runtime: the view and then each row as its own lambda.
#[test]
fn a_context_menu_is_a_view_and_its_rows() {
    let text = emitted();
    assert!(text.contains("ContextMenu({"), "{text}");
    assert!(text.contains("Item(\"Copy\", icon = Icons.fileCopy"), "{text}");
    assert!(text.contains("Item(\"Reply\", icon = Icons.replyLine"), "{text}");
}

/// `.menuWidth(361)` is the glass panel's own width (Bloom's add menu is 361 wide), an option of `Menu`.
#[test]
fn a_menu_takes_the_width_of_its_panel() {
    let root = scratch::fixture("menu-composer");
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|file| file.text.as_str()).collect();
    assert!(text.contains("menuWidth = 361"), "{text}");
}

/// A sheet takes the panel's own looks: `.bleed()`, `.presentationCornerRadius(40)`, `.presentationBackground(.card)` and no
/// handle (`.dragIndicator(.hidden)`).
#[test]
fn a_sheet_can_be_a_panel_to_the_edges() {
    let text = emitted();
    assert!(text.contains("showDragIndicator = false"), "{text}");
    assert!(text.contains("bleed = true"), "{text}");
    assert!(text.contains("cornerRadius = androidx.compose.ui.unit.Dp((40L).toFloat())"), "{text}");
    assert!(text.contains("background = Colors.card"), "{text}");
}

/// A nested back handler belongs to the selected message, not the toolbar. Its
/// action list, theme and reaction callbacks all have to survive emission.
#[test]
fn a_conversation_keeps_its_actions_theme_and_inner_back_handler() {
    let root = scratch::fixture("host-nodes");
    std::fs::write(
        root.join("Sources/HostNodes/Conversation.bloom"),
        r#"
struct MessageMenuAction {
  let label: String
  let icon: Glyph
  var hidden: Bool = false
  var destructive: Bool = false
  var startsGroup: Bool = false
  let onPress: () -> Void
}

struct Conversation: View {
  let reply: () -> Void
  let react: (String) -> Void
  let close: () -> Void
  var body: some View {
    let items = [MessageMenuAction(label: "Reply", icon: .replyLine, onPress: reply)]
    VStack {
      MessageContextMenu(
        Text("A message"), items,
        { label: "Message", reactions: ["!", "?"], onReact: react, mine: false },
      )
      .onBack { close() }
    }.buttonStyle(.plain).background(.primary).animatesColors()
  }
}
"#,
    )
    .unwrap();
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text = &files.iter().find(|f| f.text.contains("fun Conversation(")).unwrap().text;
    for fragment in [
        "OnBack({ close() })",
        "LocalBloomButtonStyle provides",
        "bloomBackground(bloomAnimatedColor(",
        "MessageContextMenu(content = ",
        "BloomMessageAction(it.label, it.onPress, it.icon, it.hidden, it.destructive, it.startsGroup)",
        "menuLabel = \"Message\"",
        "reactions = listOf(\"!\", \"?\")",
        "onReact = react",
    ] {
        assert!(text.contains(fragment), "missing {fragment} in {text}");
    }
    assert!(!text.contains("TopToolbar(onBack"), "{text}");
}
