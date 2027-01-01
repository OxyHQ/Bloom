//! Layout rules of the Android runtime that the web and Yoga follow: read in the runtime's Kotlin (Robolectric draws none of it here).

fn ui(file: &str) -> String {
    let at = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../../runtime/android/so/oxy/bloom/ui")
        .join(file);
    std::fs::read_to_string(&at).unwrap_or_else(|e| panic!("{}: {e}", at.display()))
}

/// `.alignSelf(.stretch)` in a column is as wide as the column (Yoga's `alignSelf: 'stretch'`): its room when that is fixed, else its
/// widest child's, read before any child is measured. A column ignored it, and a post's date separators were as wide as their label.
#[test]
fn a_stretched_child_of_a_column_is_as_wide_as_the_column() {
    let column = ui("FlexColumn.kt");
    assert!(column.contains("constraints.hasFixedWidth -> constraints.maxWidth"), "{column}");
    assert!(column.contains("measurables.maxOf { it.maxIntrinsicWidth(Constraints.Infinity) }"), "{column}");
    assert!(
        column.contains("if (stretchW >= 0 && items[i]?.stretch == true) given.copy(minWidth = stretchW, maxWidth = stretchW) else given"),
        "{column}"
    );
}

/// `.justify(…)` beside `.frame(minHeight:)` in a page that scrolls spreads over the least height, as CSS's `justify-content` beside
/// `min-height`: unbounded, a column skipped its justify, and Mention's TV hero (`.justify(.end).frame(minHeight: 300)`) kept its words
/// at the top. A row does the same over its least width. Compose draws it in `LayoutBoundsTest.aStackJustifiesOverItsLeastLengthInAScroll`.
#[test]
fn a_stack_justifies_over_its_least_length_in_a_scroll() {
    let column = ui("FlexColumn.kt");
    assert!(
        column.contains("if (justify != Justify.start && (boundedH || height > contentBottom)) {"),
        "{column}"
    );
    assert!(column.contains("if (boundedH) height = maxH"), "{column}");
    let row = ui("FlexRow.kt");
    assert!(
        row.contains("val spreads = justify != Justify.start && (bounded || width > contentEnd)"),
        "{row}"
    );
    assert!(row.contains("if (bounded) width = max"), "{row}");
}

/// An `ActionBar` in a `ButtonGroup` is a segment of the island, as the DOM's `.bl-button-group > .bl-actionbar`: no bleed past it. Bled in
/// a row that scrolls, the island was 12 narrower than its action (Watch's like, a pill narrower than tall).
#[test]
fn an_action_bar_in_a_button_group_does_not_bleed() {
    let views = ui("Views.kt");
    assert!(
        views.contains("val bar = if (LocalButtonGroup.current) modifier else modifier.fillMaxWidth().bleed(ENGAGEMENT_BLEED.dp)"),
        "ActionBar"
    );
}

/// The 20 dp glyph's fixed 24 dp height also disabled Button's minimum width, leaving Share
/// at 32 by 24. The trailing action needs its own width even when a post has long counts.
#[test]
fn adaptive_post_actions_keep_the_button_target_and_reserve_the_trailing_action() {
    let views = ui("Views.kt");
    let bar = views.split("fun ActionBar(").nth(1).unwrap().split("fun Action(").next().unwrap();
    assert!(bar.contains("adaptiveTouch && trailing != null && !LocalButtonGroup.current"));
    assert!(bar.contains("HStack(wrap = true, modifier = Modifier.weight(1f), content = content)"));
    let action = views.split("fun Action(").nth(1).unwrap().split("private fun RollingCount").next().unwrap();
    assert!(action.contains("val touch = adaptiveTouch && !LocalButtonGroup.current"));
    assert!(action.contains("touch -> null"), "let Button choose its touch dimensions");
    assert!(action.contains("else -> look.icon.dp + 4.dp"), "compact without the opt-in");
    assert!(views.contains(
        "touch && height == null -> Modifier.heightIn(min = h).widthIn(min = ChromeMetrics.touchTarget)"
    ));
}

/// At 115% a short draft's 40 dp line box sat 4 dp below a 48 dp microphone's centre.
/// Keep the row bottom-aligned as the draft wraps, centring only the editor within it.
#[test]
fn the_docked_editor_centres_one_line_and_keeps_the_action_at_the_foot() {
    let view = ui("PortableComposer.generated.kt");
    let row = view.split("HStack(alignment = (if (inDock) VAlign.end else VAlign.center)").nth(1).unwrap();
    let editor = row.lines().find(|line| line.contains("PortableMessageEditor(")).unwrap();
    assert!(editor.contains(".bloomAlignSelf(SelfAlign.center)"), "{editor}");
    assert!(editor.contains("if (autoGrow && maxLines > 1L) maxLines else 1L"), "{editor}");
    assert!(!editor.contains("bloomFrame(height"), "multiple lines must still grow");
    assert_eq!(view.matches(".bloomAlignSelf(SelfAlign.center)").count(), 1);
}

/// An image with no address is the placeholder alone (the web's `<img src="">`), and one the pipeline cannot read fails before any work,
/// unlogged. Each was a `MalformedURLException` thrown and logged for every row that drew an account with no avatar.
#[test]
fn an_image_with_no_address_loads_nothing() {
    let image = ui("Image.kt");
    assert!(image.contains("if (!readable(url)) return Result.failure("), "the pipeline");
    let load = image.split("suspend fun loadResult(").nth(1).unwrap();
    assert!(
        load.find("readable(url)").unwrap() < load.find("Log.w(").unwrap(),
        "refused before anything is logged"
    );
    assert!(image.contains("val none = url.isBlank()"), "BloomImage");
    assert!(
        image.contains("if (size != IntSize.Zero && bitmap == null && !none) {"),
        "BloomImage loads nothing without an address"
    );
}

/// A column in a scroll measures both shrinking and growing items naturally. Bounded columns still
/// distribute the surplus by weight (Compose measures a two-column grid in LayoutBoundsTest).
#[test]
fn a_column_grows_or_shrinks_only_with_a_bounded_height() {
    let column = ui("FlexColumn.kt");
    assert!(column.contains("fun weight(i: Int): Float = if (!boundedH) 0f else"), "{column}");
    assert!(column.contains("if (it.weight > 0f) it.weight else if (it.shrink > 0f) 1f else 0f"), "{column}");
    assert!(
        column.contains("val share = if (k == growing.lastIndex) left else (room * weight(i) / sum).toInt()"),
        "{column}"
    );
}
