# Deck: inventory of the original and what Bloom's `Deck` does about each row

What the Deck of Mention (production, React) and the old kit's `AppShell` deck mode (`Bloom/src/app-shell`, `src/panel-routing`) do, row by row, with where it
is in the code and where it stands in the new `Deck` ([ADR 0008](adr/0008-deck.md)). Mention paths are under `packages/frontend`; the kit's under `Bloom/src`.
The oracle for what is seen is Mention's own web (`/deck`, local port 4325), measured with a script (`panel` rects, radii, widths) at 1280, 1920 and 2560.

Status: **done** (built and checked in a browser by `packages/bloom-ui/checks/shell-deck.mjs`), **app** (the app declares it; Bloom has nothing to add),
**partial** (what is missing is said), **pending Fn** (a phase of the ADR), **not in the original** (the code has none).

## Measured on the original (Mention web, 4325)

| Measure | 1280x800 | 1920x1000 | 2560x1200 | Bloom's `Deck` |
|---|---|---|---|---|
| Sidebar | 260 | 260 | 260 | 260 (AppShell `navWidth`), never squeezed: done |
| First panel | x 260, 390 wide | x 260, 390 | x 260, 390 | x 260 (the first panel's start margin is 0): done |
| Other panels | 390 each | 413 each (the room that is left, shared) | 620 each (the widest) | 390 / equal share / 620: done |
| Panel top, height | 8, window - 16 | 8, window - 16 | 8, window - 16 | 8, window - 16: done |
| Gap between panels, to the window's end | 8 | 8 | 8 | `Deck.gap` 8: done |
| Radius | 28 | 28 | 28 | `Deck.radius` 28 (the Gemies' frame is 24: a token): done |
| More panels than fit | the document scrolls across (width 1852) | no | no | the row scrolls across: done (a deviation: the row, not the document, owns it) |
| Document vertical bar | none | none | none | none: done |

## Panel model and layout

| # | Original | Where | Bloom | Status |
|---|---|---|---|---|
| 1 | Deck only on web at 1024 or wider (`lg`); below it the normal layout and `/deck` redirects | `components/deck/useDeckAvailable.ts:5-8`; `_layout.tsx:167-168` | `AppShell(deck:)`: the Deck is drawn from `lg`, `main` below it (`.when(.lg)`) | done |
| 2 | Deck is a layout of the one shell: sidebar docked, no right rail, `gutter 8` | `_layout.tsx:233-275,308-330`; kit `composition.ts:41` | `AppShell` with a deck has no context panel, the sidebar docked at its token width | done |
| 3 | A panel keeps its width, never shrinks (`shrink 0`); one with a `span` grows | kit `panel-layout.ts:141,203` | `.panelWidth(w)` + `.panelGrow()`: flex `1 0 w`, `max-width` the widest; a resized panel is fixed | done |
| 4 | No collapse to one panel; the group scrolls across | kit `panel-layout.ts:145-149`, `panel-layout-css.ts:112-114` | The row `overflow-x: auto`, no bar | done |
| 5 | Horizontal scroll owner: the document on web (default), the group's own with `horizontalScroll: 'contained'`, native `ScrollArea` | kit `AppShellPanelLayout.tsx:1369-1380,1720-1739` | The row (the contained form) on every platform | done (deviation) |
| 6 | No scroll-snap in the original | grep `app-shell` | `Deck.snap`: `scroll-snap-type: x proximity`, each panel `start`; off by default | done (optional) |
| 7 | Each panel a bounded box with its own scroller, mask and soft edge; the page has no vertical bar | kit `ContentPanel.web.tsx:291-324,404,424-444` | `DeckPanel` = `Card.pinned(false).clipped()`, the screen's own `TopToolbar` viewport carries the mask | done |
| 8 | Panel frame: shared card, radius 28, `chrome elevated`, gutter 8 | kit `design-tokens/shapes.ts:7`; `styles/panel-chrome.ts` | The one card (`bl-card-panel`) with `--bl-panel-gap`, `--bl-panel-radius` set by the Deck | done |
| 9 | Panel roles' default widths (collection 380, inspector 320, context 320...) | kit `composition.ts:69-80` | `DeckState.panelWidth` 390, `minWidth` 300, `maxWidth` 620 (Mention's) | done (tokens) |
| 10 | Panel `hideBelow`, `floating` (a Dialog sheet below a width) | kit `panel-layout.ts:38-44`, `AppShellPanelLayout.tsx:200-241` | not drawn | pending F4 |
| 11 | `keepMounted`, `visible`, exit animation, `onExitComplete` | kit `panel-layout-types.ts:46-51` | a panel is in the state or not | pending F4 |
| 12 | Open and close animation: geometry 380 ms `cubic-bezier(.4,0,.2,1)`, entry `@starting-style`, reduced motion off | kit `panel-layout-css.ts:50-98,172-176` | the size is `--bl-pw`/`--bl-pgrow`/`--bl-pmax` read by `.bl-deck-panel` (`flex-basis`, `max-width`, `margin`, `opacity`, 380 ms), entry by `@starting-style`, exit by an inert picture the row keeps while it narrows; reduced motion none | done |
| 13 | Vertical axis, responsive axis by breakpoint, nested groups, vertical split | kit `panel-layout-types.ts`, `panel-layout.ts:6-13` | a panel holds parts (`DeckParts`) along `vertical` or `horizontal`; a row of parts stacks under a panel 520 wide by a container query; the kit's `{base, lg}` axis map and nested groups are not exposed | partial |
| 14 | Retained layout (`layout.retain`) | kit `RetainedPanelLayout.tsx` | not in Mention's Deck | not in scope |
| 15 | Panel colour (`colorPreset`) themes one column | kit `AppShellPanelLayout.tsx:535-549`; `_layout.tsx:343-346` | not drawn | pending F5 |
| 16 | Per-panel error boundary with Retry | kit `error-boundary/PanelErrorBoundary.tsx`; `_layout.tsx:313,334` | not drawn | pending F5 |

## Header, menu, add, close

| # | Original | Where | Bloom | Status |
|---|---|---|---|---|
| 17 | The panel's header is its screen's toolbar: title, then the grip, then a settings button (a gear) | `_layout.tsx:358-361`; `DeckColumn.tsx:40-69`; kit `PanelReorderHandle.tsx` | `deckPanelActions`: every top toolbar drawn in a panel (a pushed screen's too) ends with the grip and the gear menu; `Deck.bar` draws a header of its own for screens with no toolbar | done |
| 18 | Settings dialog: source, resizable, appearance, base colour, live updates, pause while reading, reset, remove | `DeckColumn.tsx:70-206` | a menu: move to the start, move to the end, reset width and history, close; the source, colour and live options are the app's | partial (app dialog slot pending F5) |
| 19 | Close is only in the dialog; the last panel stays (`canRemove`) | `deckSettings.ts:180-191`; `DeckColumn.tsx:193-203` | `DeckState.remove`, "Close panel" disabled for the last | done |
| 20 | Add panel: a button at the end of the row (64 wide, shown on hover, at the scroll end), a dialog choosing the source | `DeckAddPanel.bloom:10-38`; kit `panel-layout-css.ts:200-208` | `add:` slot after the last panel (the app's button), `DeckState.add(source)` | done (always visible, not hover-only) |
| 21 | At 24 panels `addPanel` does nothing | `deckSettings.ts:192-213`; `shared/deck.ts:38-43` | `DeckState.limit` 24, `canAdd` | done |
| 22 | The new panel is revealed once (`revealPanel` `{id, requestKey}`), smooth, instant under reduced motion; selecting never scrolls | kit `use-panel-reveal.ts`; `deckSettings.ts:192-213` | `DeckState.revealId/revealKey` -> `.revealPanel(id, key)`; `scrollIntoView` once per key | done |
| 23 | Duplicate sources allowed | `deckSettings.ts` | ids are unique, sources are not | done |
| 24 | `activePanel`: written by add and remove only; no setter, no ring | `deckSettings.ts:192-213`; `useRouteThemeMode.ts` | `DeckState.active`, `activate(id)`, `data-deck-active` (no ring) | done |

## Resize

| # | Original | Where | Bloom | Status |
|---|---|---|---|---|
| 25 | A divider between panels, `role="separator"`, capture of the pointer, live preview, one commit on release | kit `ResizeHandle.tsx:160-216`, `use-panel-resize.ts` | `DeckSeparator`: pointer capture, the panel's width written while it drags, `onResize(w)` on release | done |
| 26 | Range 300 to 620 (store, validator, server schema, descriptor) | `deckSettings.ts:230`; `deckValidation.ts:112` | `DeckState.minWidth/maxWidth`, `.resizeRange` | done |
| 27 | Keys: arrows 16, in RTL swapped | kit `ResizeHandle.tsx:217-231` | arrows 16, Shift 64, Home, End; the pointer and keys follow `direction` | done |
| 28 | Divider label, no `aria-value*` | kit `ResizeHandle.tsx:275-278` | `aria-label`, plus `aria-valuenow/min/max` | done (more) |
| 29 | Grip and pill visuals, hover and focus ring | kit `resize-handle-css.ts` | the pill (4 x 36), 0.32 on hover and focus, 0.55 dragging | done |
| 30 | Interrupted drag is cancelled; no double-click reset | kit `use-panel-resize.ts:67-100` | `pointercancel` and `lostpointercapture` restore the width | done |
| 31 | The width is the panel's (`updatePanel`, always clamped) and is saved | `deckSettings.ts:214-234` | `DeckState.resize`, `save()` | done |

## Reorder

| # | Original | Where | Bloom | Status |
|---|---|---|---|---|
| 32 | A grip (28 x 32) in the toolbar; drag moves the panel with the pointer, the others make way (150 ms), it lands (150 ms), then the state holds it | kit `PanelReorderHandle.tsx`, `use-panel-reorder.ts`, `panel-reorder.ts:26-72` | `DeckHandle` | done |
| 33 | Target = nearest centre among movable panels | kit `panel-reorder.ts` | the same | done |
| 34 | Escape, `pointercancel`, `lostpointercapture`, window blur or resize cancel | kit `use-panel-reorder.ts:576-610` | the same | done (Escape tested; the rest by the same path) |
| 35 | Keys on the grip: Left/Right (swapped in RTL), Home, End | kit `use-panel-reorder.ts:594-604` | the same; focus stays on the grip | done |
| 36 | Live region: "{label}, position n of m" | kit `AppShellPanelLayout.tsx:1823-1837`; `messages.ts:41` | `.bl-deck-live`, `aria-live="polite"` | done |
| 37 | Edge auto-scroll while dragging near the row's end (48 px, up to 24 per frame) | kit `use-panel-reorder.ts` | the same, one `requestAnimationFrame` loop only while it drags | done (no browser test) |
| 38 | Order saved, fixed and hidden slots keep their place | `deckSettings.ts:168-179` | `DeckState.move`; every panel is movable | done |
| 39 | Drag a panel over another's edge to split: four zones (start, end, top, bottom), three stages `rest/grown/active` as shares of the panel, slide 110 ms, lean 0.43, labels, RTL | kit `panel-drop.ts:21-36,70-144`, `PanelDropZones.tsx` | `deck-drop.ts` (the kit's numbers) over a panel's body (below its 72-point header band, where a drag reorders); the panel's screens join the other's with their histories | done |
| 39a | Keyboard way to split and stack | not in the original (drag only) | the panel menu: Split below, Split beside, Stack under the previous panel; a screen's menu: Move out, Close | done (more) |
| 39b | The divider between split parts, resizable, minimum | kit `ResizeHandle.tsx` | `DeckPartSeparator`: `role="separator"`, drag and keys, the pair keeps its total, none under 120 | done |

## Navigation and state

| # | Original | Where | Bloom | Status |
|---|---|---|---|---|
| 40 | Each panel its own history: entries, index, push, replace, go, back, forward; keys unique; empty is the root | kit `PanelNavigation.tsx:22-130`; `_layout.tsx:362-389` | `NavigationPanel` around each screen (the navigation core, docs/panel-navigation.md): `NavigationHistory` (`key`, `path`, `index`) in `DeckPartState.history`, saved with the panel; push, replace, back, forward, `go` | done |
| 41 | A press or link inside a panel goes to that panel; a modified click or an absolute URL is the browser's | kit `PanelRouterAdapter.tsx:78-115` | `NavigationLink` goes to the panel it is drawn in; `newPanel: true` or a ⌘/Ctrl-click opens a new one (`openPanel`: `state.add(path)`); a bare `push` goes to the panel last touched | done |
| 42 | The browser's address is the main panel's, not the columns' | `_layout.tsx:362-389` | the address is the active panel's (`Deck.state.active`); `@Environment(\.pathname)` follows it | done |
| 43 | Scroll position restored per panel entry | `_layout.tsx:368-379`; kit `PanelNavigation.tsx:136-168` | by the panel's id and the entry's key (memory and `bloom.scroll.<panel id>`) | done |
| 44 | State per viewer, saved under `mention:deck:workspace`, validated on read (ids, widths, history, sizes), legacy import | `deckSettings.ts:249-279`; `deckValidation.ts` | `DeckState(key:)` saves `{panels, active, next}` under its key, widths clamped on read | partial: validation of ids, sources and sizes pending F5 |
| 45 | Sync across devices: `GET/PUT /deck`, 400 ms debounce, three-way merge, 409 retry, offline backoff | `deckSync.ts`; `useDeckSync.ts` | `DeckState.onSave(snapshot)` hands the app every save and `apply(snapshot)` takes one from elsewhere (the panels it names, kept on screen when already there, widths in range, nothing sent back); the transport, the debounce, the three-way merge and the retry are the app's | partial (the hooks done; the merge is the app's) |
| 46 | `deckEnabled` is local; `homeScreen`, `syncEnabled` | `deckSettings.ts:69-129` | app | app |
| 47 | Per-panel live updates and pause while reading | `DeckColumn.tsx:212-253`; `feedUpdatePolicyContext.ts` | app | app |
| 48 | Post engagement (likes, reposts, replies, insights) opens in the panel that asked, as a split | `postEngagementPanels.ts`; `postEngagementGroup.tsx` | not drawn | pending F4 |

## Around the Deck

| # | Original | Where | Bloom | Status |
|---|---|---|---|---|
| 49 | Sidebar docked at its width in Deck, not squeezed | kit `AppShell.tsx`; measured on the original | `column(sidebar, navWidth)` never shrinks | done |
| 50 | The sidebar hides and shows with a spring and peeks at the window's edge (120 ms, radius 12) | kit `dock.ts`, `EdgeDock.tsx` | not drawn | pending F1b |
| 51 | Drawer below `md`; reveal drawer | kit `AppShellEngine.tsx`, `drawer-choice.ts` | AppShell's drawer (below `lg`) | done (AppShell) |
| 52 | Reduced motion: no transitions on the divider, the grip and the reveal | kit `panel-layout-css.ts:98`; `PanelReveal` | the pill's fade is off; the reorder moves at once; the reveal is instant | done |
| 53 | RTL: keys and drag follow the direction | kit `use-panel-reorder.ts:359`; `ResizeHandle.tsx` | keys and resize follow `direction`; the reorder drag does not mirror yet | partial F6 |
| 54 | Keyboard shortcuts for the Deck | none in the code | none | not in the original |
| 55 | Analytics | none in the Deck code | none | not in the original |
| 56 | Native (Kotlin) | kit `panel-motion.ts` | the nodes are DOM; Kotlin phase in the ADR | pending F6 |
