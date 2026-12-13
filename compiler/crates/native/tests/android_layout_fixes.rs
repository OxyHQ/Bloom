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
