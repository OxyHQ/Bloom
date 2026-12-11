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

**The grabber is the toolbar's top.** A bottom sheet's grabber (a 36 by 5 pill in a 16 strip) is the first row of the toolbar that speaks for
the sheet, above its row, so the handle and the title are one header and the title sits right under the grabber:

| | DOM | Kotlin |
| --- | --- | --- |
| The toolbar that holds it | the content's first top toolbar not inside another screen's (`sheet.ts` gives it the grabber, `hostGrabber`, `top-toolbar.ts`), found before the sheet is painted and again when a screen comes in | the screen's (`LocalSheetGrabber`, read by `ScreenChrome` and `TopToolbar`, `Chrome.kt`) |
| How it is drawn | a column: the strip (`.bl-top-toolbar-grabber`, `--bl-toolbar-grabber`), then the row; the room the toolbar reserves counts it (`dialog.css`) | the row's top padding grows by the strip and the pill is drawn in it (`sheetGrabberMark`, `Sheets.kt`); the screen's band counts it |
| A sheet whose content declares no toolbar | the sheet's own bare `TopToolbar` (`.bl-sheet-toolbar`): the strip alone, no title, no close, no row; the content keeps its 20 of padding under it | the strip alone, the card's first row (`SheetGrabber`), in the flow |
| No grabber | `.dragIndicator(.hidden)` and `.sizing(.fullScreen)`: the strip is not drawn and reserves nothing | the same |
| The drag | the whole toolbar is the sheet's handle, off its controls, however far the body has scrolled (`sheet-drag.ts`) | the card's drag (`sheetDragging`) |

**A dialog's header is the same toolbar.** `Dialog(content).topToolbar(TopToolbar(…))` makes the content that toolbar's screen in the dialog's
body, which scrolls it under the toolbar's edge; the toolbar ends with the dialog's close and names the dialog. The old header value
(`{ title, largeTitle }`) is read as that toolbar (`.titleDisplay(.large)` unless `largeTitle: false`). A dialog's `.title`, `.message` and
`.buttons` are an alert's text and actions, not a header, and stay.

## Held by

- `runtime/web/src/__tests__/sheet-toolbar.test.ts`: the grabber is the first child of the screen's toolbar (or of the bare one), the bare
  one has no close and no row, a hidden indicator and a full-screen sheet draw none, a drag on the header drags the sheet, the strip is the
  toolbar's own row (no padding, margin, gap, position or z-index between it and the title), the dialog's header is the toolbar, and no
  runtime source draws a grip or a dialog bar.
- Measured on the Pixel (Mention on 4350, Gemies on 4317): the title right under the grabber, the bare sheet's content where it was.

## Not done

- **iOS is paused** (the owner, 2026-12-11). The plan: an attached sheet is the system's sheet holding a `NavigationStack`, so the
  `TopToolbar` is the native toolbar in it, and the grabber is `.presentationDragIndicator(.visible)`, which the system draws over the
  toolbar's top; a detached card keeps its strip as its bare toolbar. Until then iOS draws its card's grabber strip as before.
- The sheet's close is labelled "Close" on every runtime (toolbar contract §9).
