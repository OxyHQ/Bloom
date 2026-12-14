//! A sheet that holds a screen with its own top toolbar, on Android (ADR 0020): the sheet's grabber is the first member of that screen's top
//! chrome stack. The toolbar draws it as the first row of its band, in flow, and its edge and fill run from the grabber's top to the chrome's
//! foot, so the grabber, the toolbar's row and the rows stuck under it are one chrome with one fill and one edge, whose fade starts at the
//! foot, never under the grabber (it sat above the toolbar, outside it, and the toolbar's edge started below it). With no toolbar in the
//! sheet the grabber stays the card's own first row. The web does the same in `sheet.ts` (`placeGrabber`, `--bl-stack-grabber`). These read
//! the runtime's Kotlin.

fn ui(file: &str) -> String {
    let at = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../../runtime/android/so/oxy/bloom/ui")
        .join(file);
    std::fs::read_to_string(&at).unwrap_or_else(|e| panic!("{}: {e}", at.display()))
}

/// The text of `source` from `start` to the first `end` after it.
fn between<'a>(source: &'a str, start: &str, end: &str) -> &'a str {
    let from = source.find(start).unwrap_or_else(|| panic!("no `{start}`"));
    let rest = &source[from..];
    &rest[..rest.find(end).unwrap_or_else(|| panic!("no `{end}` after `{start}`"))]
}

#[test]
fn the_screens_toolbar_takes_the_sheets_grabber_into_its_band() {
    let chrome = ui("Chrome.kt");
    // The screen's chrome in a sheet takes the grabber when it draws a top toolbar, before the frame is laid out, and its content starts
    // under the grabber and the band together.
    assert!(chrome.contains(
        "val toolbarGrabber = if (inSheet && sheetGrabber != null && drawnTopToolbar != null) sheetGrabber else null"
    ));
    assert!(chrome.contains("androidx.compose.runtime.SideEffect { toolbarGrabber.taken = true }"));
    assert!(chrome.contains("outer.top + statusTop + grabberRoom + (if (contentBand.value > 0.dp)"));
    assert!(chrome.contains("LocalToolbarGrabber provides toolbarGrabber"), "the toolbar is told");
    // The toolbar's edge and fill span the grabber's strip and the band: one box from the grabber's top to the foot.
    assert!(
        chrome.contains(
            "val edgeBox = status + grabberRoom + lift + m.topToolbarBand + foot + accessoryExtra\n"
        )
    );
    // The grabber is the first row of the toolbar's column, in flow, before its row of controls.
    let column = between(
        &chrome,
        "  FloatingRegion {\n    Column(Modifier.fillMaxWidth()) {",
        "CompositionLocalProvider(LocalTopToolbarControls provides true)",
    );
    assert!(column.contains("if (grabber != null) SheetGrabber(onPress = grabber.onPress)"), "{column}");
    // A toolbar that is the app's own view draws it first too.
    let free = between(&chrome, "if (free) {", "val progressive");
    assert!(free.contains("if (grabber != null) SheetGrabber(onPress = grabber.onPress)"), "{free}");
}

#[test]
fn the_sheets_own_strip_gives_way_in_the_same_frame() {
    let sheets = ui("Sheets.kt");
    assert!(sheets.contains("LocalSheetGrabber provides (if (grabber > 0.dp) grabberSlot else null)"));
    assert!(sheets.contains(
        "if (grabber > 0.dp && !grabberSlot.taken) SheetGrabber(onPress = { close() }, slot = grabberSlot)"
    ));
    // Read as it is laid out and drawn: taken in the composition's SideEffect, the strip is 0 high and empty in that frame.
    let strip = between(&sheets, "internal fun SheetGrabber(", "\n}\n");
    assert!(
        strip.contains(
            ".heightFrom { if (slot?.taken == true) 0 else SheetGeometry.grabberStrip.roundToPx() }"
        ),
        "{strip}"
    );
    assert!(strip.contains("if (!slot.taken) drawContent()"), "{strip}");
    // No absolute offset moves the grabber into the toolbar: it is a row of the toolbar's own column.
    assert!(!strip.contains("offset"), "{strip}");
}
