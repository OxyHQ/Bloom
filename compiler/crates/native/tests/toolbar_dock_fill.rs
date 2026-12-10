//! A top toolbar that docks with the row pinned under it, on Kotlin: the screen's first sticky row (`.stickyIndices`) tells the screen's
//! top toolbar how far it has docked (0 to 1 over the 12dp before it is held, from the list's own state), the toolbar's scrim fades out as
//! it docks and its fill, the surface fill the row paints, fades in, so the toolbar and the row are one block. The toolbar learns it from
//! the screen (`ScreenScroll`): the app wires nothing. The DOM runtime does the same change linked to the scroll, with a CSS scroll timeline
//! (`bloom-language/src/design-tokens/toolbar-dock.ts`), and the lead is the one number both share. These read the runtime's Kotlin: nothing here draws it (no device was connected).

use std::path::Path;

fn runtime(name: &str) -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui").join(name),
    )
    .unwrap_or_else(|e| panic!("{name}: {e}"))
}

/// The squashed text of `text` from `start` on, up to (not including) the first `end` after it.
fn between<'a>(text: &'a str, start: &str, end: &str) -> &'a str {
    let from = text.find(start).unwrap_or_else(|| panic!("no `{start}`"));
    let rest = &text[from..];
    &rest[..rest.find(end).unwrap_or_else(|| panic!("no `{end}` after `{start}`"))]
}

#[test]
fn the_lead_is_the_one_the_dom_uses() {
    let dom = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/web/design-tokens/toolbar-dock.ts"),
    )
    .expect("the dock's tokens");
    let lead = dom
        .lines()
        .find_map(|l| l.strip_prefix("export const TOOLBAR_DOCK_LEAD = "))
        .expect("TOOLBAR_DOCK_LEAD")
        .trim_end_matches(';');
    let views = runtime("Views.kt");
    assert!(
        views.contains(&format!(
            "val ramp = with(androidx.compose.ui.platform.LocalDensity.current) {{ {lead}.dp.toPx() }}"
        )),
        "the list's ramp is {lead}dp"
    );
}

#[test]
fn a_list_with_pinned_rows_tells_its_screen_how_far_the_first_has_docked() {
    let views = runtime("Views.kt");
    let list = between(&views, "val firstSticky = ", "SpeakForScreen(offset, dock)");
    // The state is the lazy list's own: where the first pinned row is, from the content's start (the toolbar's foot), no measuring of the screen.
    assert!(list.contains("state.layoutInfo.visibleItemsInfo.firstOrNull { it.key == key }"), "{list}");
    assert!(
        list.contains("((ramp - at.offset) / ramp).coerceIn(0f, 1f)"),
        "0 beyond the lead, 1 once held: {list}"
    );
    assert!(list.contains("if (at == null) 0f"), "a row that is not in sight has not docked: {list}");
    // A list with no pinned row gives the screen no dock.
    assert!(list.contains("firstSticky?.let"), "{list}");
    // A list that is a column of the page's scroll has no pinned rows, so it docks nothing.
    assert!(views.contains("SpeakForScreen(offset, null)"));
}

#[test]
fn the_toolbar_fades_its_scrim_out_and_its_surface_fill_in_as_the_row_docks() {
    let chrome = runtime("Chrome.kt");
    // The dock is the screen's, read by the toolbar from the composition: a screen whose list pins no row has none, and the toolbar is as it was.
    assert!(chrome.contains("val docking = scroll?.dock != null"));
    assert!(chrome.contains("fun docked(): Float = dock?.invoke() ?: 0f"));
    // The edge (the surface's gradient, of `.auto` and `.always` alike, ADR 0015) is `1 - docked`: no ramp is left between the toolbar
    // and the row.
    assert_eq!(chrome.matches("1f - scroll.docked()").count(), 1, "the edge's one gradient");
    // The fill is the surface fill the row paints, over the toolbar's own band, `docked` opaque.
    assert!(chrome.contains("val fill = Colors.surfaceFill"));
    let fill = between(&chrome, "if (docking) {", "FloatingRegion {");
    assert!(fill.contains(".graphicsLayer { alpha = scroll.docked() }"), "{fill}");
    assert!(fill.contains(".background(fill)"), "{fill}");
    assert!(
        fill.contains("status + lift + m.topToolbarBand + foot"),
        "from the window's top to the toolbar's foot: {fill}"
    );
    // Read in a draw layer, not composed: a scroll frame recomposes nothing.
    assert!(!fill.contains("remember"), "{fill}");
    // The app's own view (`.presentation(.content)`) draws no veil and no fill: it returns before the band.
    let content = between(&chrome, "if (free) {", "val progressive");
    assert!(content.contains("return"), "{content}");
    assert!(!content.contains("docked"), "{content}");
}
