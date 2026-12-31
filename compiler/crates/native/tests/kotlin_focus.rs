//! The D-pad's focus on the Kotlin backend (`docs/tv.mdx` §2): `.focusable()`, `.focusSection()`, `.defaultFocus()` and the remote's keys
//! are the runtime's modifiers (`Focus.kt`), `.onMoveCommand`'s closure is given its direction, and every view the D-pad can focus (a
//! press, a focusable) wears the focus look as its outermost modifier, in its own corner.

fn kotlin_of(source: &str) -> (String, Vec<String>) {
    let root =
        std::env::temp_dir().join(format!("bloom-native-focus-{}-{}", std::process::id(), source.len()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Rows");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Rows\",\n  platforms: [.android(26)],\n  targets: [.module(\"Rows\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Rows.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.as_str()).collect(), problems.iter().map(|p| p.message.clone()).collect())
}

#[test]
fn focus_modifiers_are_the_runtimes() {
    let (kotlin, problems) = kotlin_of(
        "public struct Rows: View {\n  @State private var seen = \"\"\n  @State private var playing = false\n  var body: some View {\n    VStack {\n      HStack {\n        Text(\"a\").focusable().defaultFocus()\n        Text(\"b\").focusable(false)\n      }\n      .focusSection()\n      Text(seen)\n        .focusable()\n        .onMoveCommand { direction in\n          if direction == .left { seen = \"left\" }\n        }\n        .onPlayPauseCommand { playing = !playing }\n        .onExitCommand { seen = \"\" }\n    }\n    .onFocusChange { focused in seen = focused ? \"in\" : \"out\" }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    for call in [
        ".bloomFocusSection()",
        ".bloomDefaultFocus()",
        ".bloomFocusable(false)",
        ".bloomOnMoveCommand(",
        ".bloomOnPlayPauseCommand(",
        ".bloomOnExitCommand(",
        ".bloomOnFocusChange(",
    ] {
        assert!(kotlin.contains(call), "{call} in {kotlin}");
    }
    // The direction is the runtime's `MoveCommandDirection` (`Focus.kt`), as the closure is given it.
    assert!(kotlin.contains("direction == MoveCommandDirection.left"), "{kotlin}");
    // Each focusable view wears the look; the one that is not focusable wears none.
    assert_eq!(kotlin.matches(".bloomFocusLook(").count(), 2, "{kotlin}");
}

#[test]
fn a_press_wears_the_focus_look_outside_its_corner() {
    let (kotlin, problems) = kotlin_of(
        "public struct Rows: View {\n  @State private var n = 0\n  var body: some View {\n    VStack {\n      Text(\"card\").padding(.md).corner(.lg).onPress { n += 1 }\n      Text(\"plain\").corner(.lg)\n      Text(\"again\").onPress { n += 1 }.focusable(false)\n      Text(\"once\").onPress { n += 1 }.focusable()\n      Text(\"own\").onPress { n += 1 }.when(.focused) { v in v.ring(.primary, .thick) }\n    }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    // The card and the press that is a stop once; not the press `.focusable(false)` takes out of the order, nor the one with a
    // focused look of its own.
    assert_eq!(kotlin.matches(".bloomFocusLook(").count(), 2, "{kotlin}");
    assert_eq!(kotlin.matches(".bloomFocusable(").count(), 1, "{kotlin}");
    assert!(kotlin.contains(".bloomFocusable(false)"), "{kotlin}");
    // Compose's chain runs from the outside in: the look comes before the card's press and its clip.
    let look = kotlin.find(".bloomFocusLook(corner = Corner.lg)").expect("the look in the card's corner");
    let corner = kotlin.find(".bloomCorner(Corner.lg)").expect("the clip");
    let press = kotlin.find(".bloomOnPress(").expect("the press");
    assert!(look < press && press < corner, "{kotlin}");
}

/// A screen of a stack in front always has the focus (`screenFocus`, `Focus.kt`): coming back, the view it left; pushed, its
/// `.defaultFocus()` or, without one, its first view, as soon as a focusable view joins it, so a page with the rail hidden (a player, a
/// channel) is never left with nothing the D-pad can move.
#[test]
fn a_screen_in_front_always_takes_the_focus() {
    let focus = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/ui/Focus.kt"),
    )
    .expect("Focus.kt");
    let screen = &focus[focus.find("internal fun Modifier.screenFocus").expect("screenFocus")..];
    assert!(screen.contains("LaunchedEffect(inFront, keys, key)"), "{screen}");
    // The stack's base is keyed by its route: a TV's rail destination replacing it takes the focus as a screen brought in front.
    let nav = runtime("Navigation.kt");
    let base = nav.split_once("shown = { cover < 0 }").expect("root layer").1;
    let base = base.split_once(") {").expect("layer content").0;
    assert!(base.contains("inFront = parentInFront && nav.top() == null"), "{base}");
    assert!(base.contains("key = nav.base"), "{base}");
    assert!(base.contains("frame = if (detail == 0) above else Modifier"), "{base}");
    assert!(nav.contains("Modifier.screenFocus(inFront, focus, key)"), "{nav}");
    assert!(
        nav.contains("inFront = parentInFront && nav.top() === entry"),
        "a covered detail cannot take focus"
    );
    assert!(screen.contains("!inFront && !keys && state.holds"), "the old screen releases text input");
    // No timer: with nothing focusable yet, the screen waits for a focusable view to join it (`FocusLookNode`, a Button), then enters.
    assert!(screen.contains("snapshotFlow { state.joined }.first { it != joined }"), "{screen}");
    assert!(!screen.contains("delay("), "{screen}");
    assert!(focus.contains("currentValueOf(LocalScreenFocus)?.join()"), "{focus}");
    assert!(screen.contains("runCatching { requester.requestFocus() }"), "{screen}");
    // The TV host lets that request in before the first key, as it lets a starting `.defaultFocus()` in.
    assert!(screen.contains("BloomFocusStart.taking = true"), "{screen}");
}

fn runtime(file: &str) -> String {
    std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/ui")
            .join(file),
    )
    .unwrap_or_else(|e| panic!("{file}: {e}"))
}

/// Back in a row (`docs/tv.mdx` §2), a TV app's: from a card past the row's first, the focus goes to the first card and the row back to
/// its start; on the first card the row lets Back by. Every view the D-pad can focus joins the row it is drawn in, and the first is the
/// one nearest its leading edge, wherever the row has scrolled.
#[test]
fn back_in_a_row_returns_to_its_first_card() {
    let views = runtime("Views.kt");
    let area = &views[views.find("fun ScrollArea(").expect("ScrollArea")..];
    let row = &area[..area.find("} else {").expect("the horizontal branch")];
    assert!(row.contains("RowBack(row, state)"), "{row}");
    assert!(row.contains("LocalRowFocus provides row"), "{row}");
    let focus = runtime("Focus.kt");
    let back = &focus[focus.find("internal fun RowBack(").expect("RowBack")..];
    assert!(
        back.contains("BackHandler(enabled = keys && LocalBackInFront.current && focused != null && focused !== row.first(rtl))"),
        "{back}"
    );
    assert!(back.contains("first.requestFocus()"), "{back}");
    assert!(back.contains("if (scroll != null) scope.launch { scroll.animateScrollTo(0) }"), "{back}");
    assert!(focus.contains("row = currentValueOf(LocalRowFocus)?.also { it.cards.add(this) }"), "{focus}");
    assert!(focus.contains("if (!grid) return attached.minByOrNull { it.leading(rtl) }"), "{focus}");
    // A vertical scroll inside a row is no part of it.
    let column = &area[area.find("} else {").expect("the vertical branch")..];
    assert!(column.contains("LocalRowFocus provides null"), "{column}");
}

/// Back in a grid (`docs/tv.mdx` §2), Instagram TV's: from a cell past the first, the focus goes to the top row's first cell (which the
/// focus brings into view); from there Back is the screen's, the rail and then the exit dialog. Only on a TV.
#[test]
fn back_in_a_grid_returns_to_its_first_cell() {
    let grid = runtime("ResponsiveGrid.kt");
    assert!(
        grid.contains(
            "if (LocalTv.current) androidx.compose.runtime.remember { RowFocus(grid = true) } else null"
        ),
        "{grid}"
    );
    assert!(grid.contains("if (grid != null) RowBack(grid, null)"), "{grid}");
    assert!(grid.contains("CompositionLocalProvider(LocalRowFocus provides grid, content)"), "{grid}");
    assert!(grid.contains("Layout(cells, modifier)"), "{grid}");
    let focus = runtime("Focus.kt");
    assert!(
        focus.contains("attached.minWithOrNull(compareBy<FocusLookNode>({ it.top() }, { it.leading(rtl) }))"),
        "the top row's first: {focus}"
    );
}

/// The TV host's Back (`docs/tv.mdx` §2) is the last asked: drawn before the app, it moves the focus one step towards the leading edge
/// (into the rail from a row's first card) and, with nowhere to go, asks before the app closes, Keep watching first and focused.
#[test]
fn the_tv_hosts_back_moves_towards_the_rail_then_asks() {
    let tv = runtime("Tv.kt");
    assert!(tv.contains("TvBack()\n      content()"), "{tv}");
    assert!(tv.contains("if (!focus.moveFocus(leading)) asking = true"), "{tv}");
    assert!(tv.contains("FocusDirection.Right else androidx.compose.ui.focus.FocusDirection.Left"), "{tv}");
    let dialog = &tv[tv.find("internal fun TvExitDialog(").expect("TvExitDialog")..];
    let stay = dialog.find("words.stay, onPress = onStay").expect("Keep watching");
    let exit = dialog.find("words.exit, onPress = onExit").expect("Exit");
    assert!(stay < exit, "Keep watching comes first: {dialog}");
    assert!(dialog.contains(".focusRequester(stay)"), "{dialog}");
    assert!(dialog.contains("onDismissRequest = onStay"), "Back closes it: {dialog}");
    assert!(dialog.contains("shown.animateTo(1f, TvMotion.dismiss)"), "{dialog}");
    // No system bars over it, as none over the app: its window's, as every window presented on a TV (`presentationWindow`), never its own.
    assert!(dialog.contains("val window = presentationWindow(lightBars = !LocalDark.current)"), "{dialog}");
    assert!(!dialog.contains("systemBars()"), "{dialog}");
    // Screensaver between them, where the app has one for this device: it closes the dialog and shows it now.
    let saver = dialog
        .find("words.screensaver, onPress = { onStay(); BloomScreensaver.show() }")
        .expect("Screensaver");
    assert!(stay < saver && saver < exit, "Keep watching, Screensaver, Exit: {dialog}");
    assert!(dialog.contains("if (BloomScreensaver.hosts > 0) {"), "{dialog}");
    assert!(
        tv.contains(
            "\"es\" to TvExitMessages(\"¿Salir de %s?\", \"Seguir viendo\", \"Salir\", \"Salvapantallas\")"
        ),
        "{tv}"
    );
    assert!(tv.contains("val width = 326.dp") && tv.contains("val button = 221.dp"), "{tv}");
    assert!(
        tv.contains("\"en\" to TvExitMessages(\"Exit %s?\", \"Keep watching\", \"Exit\", \"Screensaver\")"),
        "{tv}"
    );
}

/// On a TV, a section the page's scroll cuts at its top or bottom is dimmed (`spec.tv.partlyShown`) until it shows whole or holds the
/// focus; the page's vertical scrolls give their box to what they scroll only inside the TV host.
#[test]
fn a_section_the_pages_edges_cut_is_dimmed_on_a_tv() {
    let focus = runtime("Focus.kt");
    let section = &focus[focus.find("fun Modifier.bloomFocusSection()").expect("bloomFocusSection")..];
    assert!(section.contains(".then(if (page != null) PartlyShownElement(page) else Modifier)"), "{section}");
    assert!(focus.contains("val target = if (cut && !holds) TvScreen.partlyShown else 1f"), "{focus}");
    // Only the page's height: a row's cards past its right edge do not count.
    assert!(
        focus.contains(
            "cut = (bounds.top < 0f && bounds.bottom > 0f) || (bounds.top < height && bounds.bottom > height)"
        ),
        "{focus}"
    );
    let views = runtime("Views.kt");
    assert_eq!(
        views.matches("if (LocalTv.current) remember { PageViewport() } else null").count(),
        2,
        "ScrollView and ScrollArea"
    );
    assert_eq!(views.matches(".pageViewport(page).verticalScroll(").count(), 2, "{views}");
    let scale = runtime("Scale.generated.kt");
    assert!(scale.contains("val partlyShown: Float = 0.6f"), "{scale}");
}

/// A media card on a TV (BloomUI's `MediaCard`): Centre held opens it as a press does, and its preview plays once the focus has rested on
/// it; both lower to the runtime's press and focus.
#[test]
fn a_media_cards_hold_and_preview_lower() {
    let (kotlin, problems) = kotlin_of(
        "public struct Rows: View {\n  let onPress: () -> Void\n  var preview: View? = none\n  @State private var focused = false\n  @State private var previewing = false\n  var body: some View {\n    VStack {\n      if previewing, let preview { preview } else { Text(\"poster\") }\n    }\n    .onPress { onPress() }\n    .onLongPress(Viewport.shared.tv ? onPress : none)\n    .onFocusChange { now in focused = now }\n    .task(id: focused) {\n      if !focused || preview == none { return }\n      try? await sleep(for: .milliseconds(870.0))\n      if focused { previewing = true }\n    }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(kotlin.contains("onLongPress = "), "{kotlin}");
    assert!(kotlin.contains(".bloomOnFocusChange("), "{kotlin}");
}

/// `.focused($on)` on a view that is not a field (SwiftUI's): the runtime's `bloomFocused` with the binding, which writes it as the focus
/// arrives and leaves and moves the focus there when it is set; a field keeps it as its own parameter.
#[test]
fn focused_binds_any_view_s_focus() {
    let (kotlin, problems) = kotlin_of(
        "public struct Rows: View {\n  @State private var first = false\n  @State private var typing = false\n  @State private var text = \"\"\n  var body: some View {\n    VStack {\n      Button(\"a\").onPress {}.focused($first)\n      Text(\"b\").focusable().focused(Binding(get: first, set: { on in first = on }))\n      TextField($text, \"Name\").focused($typing)\n    }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert_eq!(kotlin.matches(".bloomFocused(").count(), 2, "{kotlin}");
    // The field's focus is its own.
    assert!(kotlin.contains("focused = "), "{kotlin}");
    let focus = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/ui/Focus.kt"),
    )
    .expect("Focus.kt");
    let focused = &focus[focus.find("fun Modifier.bloomFocused").expect("bloomFocused")..];
    // Set, it asks for the focus while keys drive the app, as a starting `.defaultFocus()` does past the TV host's start.
    assert!(focused.contains("if (!keys || !want || has) return@LaunchedEffect"), "{focused}");
    assert!(focused.contains("BloomFocusStart.taking = true"), "{focused}");
    // The focus arriving or leaving writes the binding.
    assert!(focused.contains("if (latest.get() != has) latest.set(has)"), "{focused}");
}

/// A `Menu` on a TV (`docs/tv.mdx` §2) is the anchored panel under its control, never the engine's glass menu: opened from the D-pad, its
/// first row takes the focus (Back closes it, the arrows move through it), and its rows wear the focus look.
#[test]
fn a_menu_on_a_tv_takes_the_d_pad() {
    let ui =
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui");
    let controls = std::fs::read_to_string(ui.join("Controls.kt")).expect("Controls.kt");
    assert!(controls.contains("supportsGlassMenu() && !LocalTv.current"), "the glass menu off a TV only");
    assert!(controls.contains(".bloomFocusLook(MenuGeometry.corner)"), "a row wears the focus look");
    let anchored = std::fs::read_to_string(ui.join("AnchoredMenu.kt")).expect("AnchoredMenu.kt");
    assert!(anchored.contains("PopupProperties(focusable = true, dismissOnBackPress = true"), "{anchored}");
    assert!(anchored.contains("if (!open || !keys) return@LaunchedEffect"), "{anchored}");
    assert!(anchored.contains(".focusRequester(rows)\n          .focusGroup()"), "{anchored}");
}

/// `.focused($on)` on a view of the app's own (a card struct) is drawn on the box around it, as `.defaultFocus()` is.
#[test]
fn focused_binds_a_view_value_s_focus() {
    let (kotlin, problems) = kotlin_of(
        "struct Card: View {\n  var body: some View { Text(\"card\").onPress {} }\n}\n\npublic struct Rows: View {\n  @State private var first = false\n  var body: some View {\n    VStack {\n      Card().focused($first)\n    }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(kotlin.contains(".bloomFocused(Binding({ first }, { first = it }))"), "{kotlin}");
}

/// `.focusScrollAnchor(…)` (`docs/tv.mdx` §2): a vertical scroll's own place for the focused view while keys drive the app, Compose's
/// `BringIntoViewSpec` set on that scroll alone. `third` is the page's pivot, `center` the middle, `bottom` the view's foot at the
/// scroll's foot past a TV's overscan (Instagram TV's profile grid); touch, and the scrolls inside it, keep theirs.
#[test]
fn focus_scroll_anchor_sets_the_scrolls_spec() {
    let (kotlin, problems) = kotlin_of(
        "public struct Rows: View {\n  var body: some View {\n    VStack {\n      ScrollView { Text(\"page\") }.focusScrollAnchor(.bottom)\n      ScrollArea { Text(\"area\") }.focusScrollAnchor(.center)\n      ScrollArea { Text(\"plain\") }\n    }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(kotlin.contains("focusScrollAnchor = FocusScrollAnchor.bottom"), "{kotlin}");
    assert!(kotlin.contains("focusScrollAnchor = FocusScrollAnchor.center"), "{kotlin}");
    assert_eq!(kotlin.matches("focusScrollAnchor =").count(), 2, "{kotlin}");

    let focus = runtime("Focus.kt");
    assert!(focus.contains("enum class FocusScrollAnchor { third, center, bottom }"), "{focus}");
    let distance = &focus[focus.find("internal fun focusScrollDistance(").expect("focusScrollDistance")..];
    let distance = &distance[..distance.find("\n}\n").expect("its end")];
    // `third` is the page's pivot; a view longer than the scroll shows from its start; `center` the middle; `bottom` the foot past the
    // overscan's share of the scroll.
    assert!(
        distance.contains(
            "anchor == FocusScrollAnchor.third -> FocusPivot.calculateScrollDistance(offset, size, containerSize)"
        ),
        "{distance}"
    );
    assert!(distance.contains("size > containerSize -> offset"), "{distance}");
    assert!(
        distance.contains("anchor == FocusScrollAnchor.center -> offset + size / 2f - containerSize / 2f"),
        "{distance}"
    );
    assert!(distance.contains("val room = TvScreen.overscan * containerSize"), "{distance}");
    // `bottom` is the least scroll: out at the foot, up to the foot's room; out at the top, down to the top's room; in view, no move.
    assert!(distance.contains("offset + size > foot -> offset + size - foot"), "{distance}");
    assert!(distance.contains("offset < room -> offset - room"), "{distance}");
    assert!(distance.contains("else -> 0f"), "{distance}");
    // Only while keys drive the app: the page's spec is then the pivot; under touch the scroll keeps the platform's.
    let spec = &focus[focus.find("internal fun focusAnchorSpec(").expect("focusAnchorSpec")..];
    assert!(spec.contains("outer !== FocusPivot -> outer"), "{spec}");

    // Both vertical scrolls set it on their own scroll and give their content the page's again.
    let views = runtime("Views.kt");
    assert_eq!(
        views.matches("LocalBringIntoViewSpec provides focusAnchorSpec(focusScrollAnchor, ").count(),
        2,
        "ScrollView and ScrollArea: {views}"
    );
    let area = &views[views.find("fun ScrollArea(").expect("ScrollArea")..];
    let column = &area[area.find("} else {").expect("the vertical branch")..];
    let column = &column[..column.find("\n}\n").expect("its end")];
    assert!(column.contains("LocalBringIntoViewSpec provides outer,"), "{column}");
    let scroll = &views[views.find("fun ScrollView(").expect("ScrollView")..];
    let scroll = &scroll[..scroll.find("\n}\n").expect("its end")];
    assert_eq!(
        scroll.matches("LocalBringIntoViewSpec provides outerFocusSpec").count(),
        2,
        "content and inset: {scroll}"
    );
    assert_eq!(
        scroll.matches("focusScrollAnchor = focusScrollAnchor").count(),
        2,
        "the refreshing scrolls: {scroll}"
    );
}

/// A page's head stays while the focus is on its first screen (`docs/tv.mdx` §2): a page's own vertical scroll gives the pivot how far it
/// has scrolled, and a view the page shows whole at its start holds the page there (an app starting on a hero's Play keeps the app's mark
/// and the hero's title on screen); past the first screen the focused row is the pivot's, a third from the top.
#[test]
fn a_pages_head_stays_while_the_focus_is_on_its_first_screen() {
    let focus = runtime("Focus.kt");
    let distance =
        &focus[focus.find("internal fun pageHeadScrollDistance(").expect("pageHeadScrollDistance")..];
    let distance = &distance[..distance.find("\n}\n").expect("its end")];
    assert!(distance.contains("val fromStart = offset + scrolled"), "{distance}");
    assert!(distance.contains("val foot = containerSize - TvScreen.overscan * containerSize"), "{distance}");
    assert!(
        distance.contains(
            "if (fromStart >= 0f && fromStart + size <= foot) -scrolled else FocusPivot.calculateScrollDistance(offset, size, containerSize)"
        ),
        "{distance}"
    );
    let spec = &focus[focus.find("internal fun focusAnchorSpec(").expect("focusAnchorSpec")..];
    let spec = &spec[..spec.find("\n  }\n").expect("its end")];
    assert!(spec.contains("scrolled != null -> PageHeadPivot(scrolled)"), "{spec}");
    // Both vertical scrolls say how far they have scrolled.
    let views = runtime("Views.kt");
    assert_eq!(
        views.matches("focusAnchorSpec(focusScrollAnchor, outer, scrolledBy)").count(),
        1,
        "ScrollArea: {views}"
    );
    assert_eq!(
        views.matches("focusAnchorSpec(focusScrollAnchor, outerFocusSpec, scrolledBy)").count(),
        1,
        "ScrollView: {views}"
    );
}
