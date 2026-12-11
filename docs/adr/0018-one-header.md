# ADR 0018: One header for screens, sheets and dialogs

- **Status:** accepted 2026-12-11 (the owner: a sheet's and a dialog's header is the toolbar screens use, and the grabber is part of it).
- **Builds on:** [toolbar contract](../toolbar-contract.md) §5 (a screen in a sheet: the host draws its own control), [toolbar naming](../toolbar-naming.md).

## Why

A bottom sheet drew its grabber as a block of its own (the DOM's `bl-sheet-grip`, a 36 px row; Kotlin's `SheetHandle`, a box laid over the
content), and the sheet's title came under it in the screen's toolbar: the grabber looked detached and the title sat 36 px lower than it
needed to. A dialog drew a header of its own too (the DOM's `bl-dialog-bar`, an absolute bar with its own close and a large title that
collapsed into it), and the apps drew a third and fourth: about thirty sheets in Mention and BloomUI's settings dialog made a title row by
hand (an `HStack` of a `Text` and a close `Button`), each with its own padding, font and close.

## Decision

**One header.** A sheet's and a dialog's header is Bloom's `TopToolbar`, the one screens draw: its title, its leading and trailing items, its
presentation, its glass and its edge. The content declares it as a screen does (`.topToolbar(TopToolbar(title).toolbar { … })`); the host adds
its own control (the close, the last item, as Back is a pushed screen's first). No component, package or app draws a title row for a sheet.

**The grabber is the header's first row.** A bottom sheet's grabber (a 36 by 5 pill in a 16 strip) is the sheet's own toolbar, the panel's
first row above what scrolls, and the toolbar of the screen the sheet holds is the row right under it, with nothing between them: the handle
and the title are one header, the title right under the grabber. Nothing scrolls under the grabber, so it shows the sheet's own surface, and
the screen's toolbar fades the content from its own top, as the original sheet did (first drawn with the strip inside the screen's toolbar,
its edge then laid a dark band over the grabber on the Pixel; measured again, it is this):

| | DOM | Kotlin |
| --- | --- | --- |
| The strip | the sheet's own bare `TopToolbar` (`.bl-sheet-toolbar`, `sheet.ts`): the grabber (`.bl-top-toolbar-grabber`, `--bl-toolbar-grabber`), no title, close, row or edge, the panel's first row | the card's first row (`SheetGrabber`, `Sheets.kt`), in the flow |
| The screen's toolbar | the content's first top toolbar not inside another screen's (`data-sheet-header`): sticky at the top of the body, right under the strip | the screen's (`ScreenChrome`), at the top of the card's content, right under the strip |
| A sheet whose content declares no toolbar | the strip alone; the content keeps its 20 of padding under it | the same |
| No grabber | `.dragIndicator(.hidden)` and `.sizing(.fullScreen)`: no strip | the same |
| The drag | the strip and the screen's toolbar are the sheet's handle, off their controls, however far the body has scrolled (`sheet-drag.ts`) | the card's drag (`sheetDragging`) |

A full-screen sheet's toolbar pads by the device's safe area with `TopToolbar(…).safeArea(true)` (on Kotlin the screen's `topToolbarSafeArea`:
its chrome draws the bar below the status bar), as the story gallery's does.

**A dialog's header is the same toolbar.** `Dialog(content).topToolbar(TopToolbar(…))` makes the content that toolbar's screen in the dialog's
body, which scrolls it under the toolbar's edge; the toolbar ends with the dialog's close and names the dialog. The old header value
(`{ title, largeTitle }`) is read as that toolbar (`.titleDisplay(.large)` unless `largeTitle: false`). A dialog's `.title`, `.message` and
`.buttons` are an alert's text and actions, not a header, and stay.

## Held by

- `runtime/web/src/__tests__/sheet-toolbar.test.ts`: the strip is the sheet toolbar's row above the body and the screen's toolbar the body's
  first row, the strip has no close, row or edge, a hidden indicator and a full-screen sheet draw none, a drag on the header drags the sheet,
  the strip is the toolbar's own row (no padding, margin, gap, position or z-index), the dialog's header is the toolbar, and no
  runtime source draws a grip or a dialog bar.
- `compiler/crates/native/tests/kotlin_top_toolbar_safe_area.rs`: `.safeArea(true)` is the screen's `topToolbarSafeArea` on Kotlin.
- Measured on the Pixel (Mention on 4350, Gemies on 4317, and Mention's APK): the title right under the grabber, the bare sheet's content where it was.

## Not done

- **iOS is paused** (the owner, 2026-12-11). The plan: an attached sheet is the system's sheet holding a `NavigationStack`, so the
  `TopToolbar` is the native toolbar in it, and the grabber is `.presentationDragIndicator(.visible)`, which the system draws over the
  toolbar's top; a detached card keeps its strip as its bare toolbar. Until then iOS draws its card's grabber strip as before, and its `TopToolbar` has no `.safeArea`.
- The sheet's close is labelled "Close" on every runtime (toolbar contract §9).
