# Deck: what the original does, row by row, and what Bloom's `Deck` does about each

The original is Mention's web (production React, served locally on port 4325, `/deck`) and the old kit's panel system it uses (`Bloom/src/app-shell`, `src/panel-routing`).
Every row says where the original does it (file and line), whether it was **verified in the original** running (a capture or a measure, listed below) or only read in the code, what
Bloom's `Deck` ([ADR 0009](adr/0009-deck.md)) does, and its status: **done** (built and checked in a browser by `ui/checks/shell-deck.mjs`), **app** (the app
declares it), **partial**, **pending**, **not in the original** (then it is not in Bloom either).
Mention paths are under `packages/frontend`, the kit's under `Bloom/src`. Captures are in `.android-build/mention-web-shots/deck/` (`oracle/` the original, `compare/` Bloom,
`side-by-side/` both): `1-add-panel`, `2-likes-split`, `3-close-split`, `4-settings-dialog`.

## What was in Bloom's Deck and is not in the original (taken out)

The first cuts added things nobody asked for and the original does not do. They are gone:

| Taken out | Why |
|---|---|
| Drop zones (a panel dragged onto the edge of another splits it: `deck-drop.ts`, `onSplit`, `stack`) | The kit has `PanelDropZones.tsx` for an app-owned drag; Mention's `_layout.tsx` passes no `drop`, and nothing in `components/deck` or the engagement code uses it. Not verified in the browser as doing nothing; absent in the code. |
| Split beside / split below / stack under the previous panel / move to start / move to end in a menu | The original's gear opens a settings dialog (verified), not a menu of moves. |
| A horizontal axis, a row of parts stacking under 520 points (container query) | Mention's engagement splits are vertical; its video replies are the one horizontal case, and that is the app's layout of a video route, not a Deck feature. |
| `Deck.bar`, a header strip of the Deck's own | The header is each screen's own toolbar (verified: title, grip, gear). |
| `Deck.snap` (scroll-snap) | None in the kit or in Mention (grep). |
| A part menu (move out, close screen) | The engagement panel has a close button in its toolbar (verified), nothing else. |

## Measured on the original (1280x800, 1920x1000, 2560x1200)

| Measure | Original | Bloom |
|---|---|---|
| Sidebar, first panel | 260; the first panel at x 260, 390 wide (main, fixed) | the same |
| The other panels | 390 at 1280 (the Deck scrolls across: document 1852 wide); 413 at 1920 (the room that is left shared); 620 at 2560 (the widest) | the same (the row scrolls, not the document) |
| Panel top, height, gap, radius | 8, window - 16, 8 between and at the window's end, 28 | the same (`Deck.gap`, `Deck.radius`) |
| Handle between two panels | `role="separator"`, vertical, a strip 20 wide centred on the gap (x 1065 for a gap at 1071 to 1079) | the same, 20 wide |
| An engagement panel (the likes of a post) | the host panel is two cards, 488 high each (984 less the gap 8, shared equally), the second from y 504, both 28 round, same width; a handle between: `role="separator"`, horizontal, 390 x 20 at y 490 (centred on the gap) | the same numbers (`2-likes-split`) |
| Closing it | the card goes within ~300 ms and the post's card takes the room back (984) | 380 ms, the kit's geometry; the room is taken back (`3-close-split`) |
| Resize by drag (Trending -60 px) | 413 -> 388, the others 413 -> 425: the dragged panel's width is a basis and **every panel still takes its share of the room that is left** | the same (a resize sets the width; `flexible` stays) |
| Settings (the gear) | a dialog: Column feed, Allow resizing, Appearance (Surface), Base colour, Update in real time, Pause updates while reading, Reset panel settings, Remove panel (`4-settings-dialog`) | the app's rows (`settings:`), then Allow resizing, Appearance, Reset, Remove |
| A post tapped in a panel | opens in that panel with a Back arrow (its own history), the others stay | the same (`NavigationPanel`) |

## Rows

| # | Original | Where | Verified | Bloom | Status |
|---|---|---|---|---|---|
| 1 | Deck only on web at 1024 or wider; below it the normal layout | `components/deck/useDeckAvailable.ts:5-8` | code | `AppShell(deck:)` from `lg`, `main` below it | done |
| 2 | The sidebar docked at 260, no right rail, `gutter 8` | `_layout.tsx:233-275,308-330` | yes (measures) | the same; no context panel with a Deck | done |
| 3 | Panels: `shrink 0`; `width` is the basis, `grow` takes the room that is left up to the widest (620) | kit `panel-layout.ts:141,194-203` | yes (413 at 1920, 620 at 2560) | `--bl-pw`, `--bl-pgrow`, `--bl-pmax` | done |
| 4 | More panels than fit: the group scrolls across, no collapse | kit `panel-layout.ts:145-149` | yes (document 1852 at 1280) | the row scrolls along itself, no bar | done (the row owns it, not the document) |
| 5 | Each panel a bounded box with its own scroller, mask and soft edge; the page has no vertical bar | kit `ContentPanel.web.tsx:291-324` | yes | `DeckPart` = the shared card, clipped | done |
| 6 | Shared card: radius 28, gutter 8, no elevation | kit `design-tokens/shapes.ts:7` | yes | tokens `--bl-panel-gap`, `--bl-panel-radius` set by the Deck | done |
| 7 | The main panel is the first column: 390, not resizable, no grip or gear. It hosts the app's route host (`<Slot/>`: every route, URL-driven) and its bottom bar | `_layout.tsx:277-307` | yes | `AppShell(deck:)` draws `main` (and `footer`) as the Deck's first panel (`deckLeading`): the app's one page stack, fixed (`panelGrow(false)`, no handle, no grip), never saved, not in `DeckState.panels` | done |
| 8 | Header = the screen's toolbar: title, then grip, then gear; a panel the screen draws no toolbar for has none | `_layout.tsx:358-361`; `DeckColumn.tsx:40-69` | yes | `deckPanelActions`: every top toolbar in a panel ends with grip and gear | done |
| 9 | The gear opens "Panel settings": source, Allow resizing, Appearance, colour, live updates, pause, Reset, Remove; the last panel cannot be removed | `DeckColumn.tsx:70-206` | yes (dialog) | a dialog: the app's rows (`settings:`), Allow resizing, Appearance, Reset, Remove | done (the app's rows are the app's: Column feed, colour, live) |
| 10 | Add panel: a round button at the end of the row, shown on hover/focus, a dialog choosing the source; nothing at 24 | `DeckAddPanel.bloom:10-38`; kit `panel-layout-css.ts:200-208` | code | `add:` slot (`DeckAdd`: 64 x 96 strip, shown on hover/focus), `DeckState.add`, `limit` 24 | done |
| 11 | The new panel is revealed once (smooth, instant under reduced motion) | kit `use-panel-reveal.ts`; `deckSettings.ts:192-213` | code | `revealPanel(id, key)`, after its size is reached | done |
| 12 | Open and close motion: geometry 380 ms `cubic-bezier(.4,0,.2,1)`, entry `@starting-style`, reduced motion off | kit `panel-layout-css.ts:50-98,172-176` | partial (the engagement closes in ~300 ms) | custom properties; a panel the state brings grows from nothing, a moved one never does (`presence`); an inert picture while it goes, in its own place | done |
| 13 | Resize: a handle between panels, `role="separator"`, capture, live, one commit; keys: the two arrows, 16 each (measured: no Shift, no Home or End); range 300-620 | kit `ResizeHandle.tsx`; `deckSettings.ts:230` | yes (separator, drag) | `DeckSeparator` | done |
| 14 | The handle's look: a grip 15 x 25 (25 x 15 across), radius 4, a hairline, three lines 2 apart, shown on hover, focus or drag, following the pointer along the edge | kit `resize-handle-css.ts` | code | `.bl-grip` | done (hover not compared against a capture) |
| 15 | Reorder: a grip in the toolbar; the panel follows the pointer, the others make way after the centre passes, 150 ms; Esc cancels; keys; live region; edge scroll | kit `use-panel-reorder.ts` | yes (the panel follows the pointer, the others stay until it passes) | `DeckHandle` on the shared `reorder.ts` (Android `Reorder.kt`): one commit on drop, the row moved in place (`moveBefore`), keys glide the others | done |
| 16 | Per panel history: entries, index, push, replace, go, back, forward; keys unique; saved with the panel | kit `PanelNavigation.tsx`; `_layout.tsx:362-389` | yes (a post opens in the panel, Back arrow) | `NavigationPanel` (the navigation core), `DeckPartState.history` | done |
| 17 | The address bar is the MAIN panel's (`<Slot/>`, Expo Router); a column never writes it: its own history is saved with it, and a sidebar press navigates the main panel (verified: a link in a column leaves the URL and `history.length` alone) | `_layout.tsx:294-303,362-389` | yes | the main panel is the page's stack (owns the address, Back, Forward); each column's `NavigationPanel` has `active: false` while there is a first panel | done |
| 18 | A link opens in its panel; a modified click opens a new one | kit `PanelRouterAdapter.tsx:78-115` | code | `NavigationLink(newPanel: true)`, ⌘-click, `openInNewPanel` -> `DeckState.add` | done |
| 19 | State saved per viewer (`mention:deck:workspace`: `records[viewer]`, `layoutModes[viewer]`), validated on read, order, widths, history, each column's scroll offsets, base colour and switches | `deckSettings.ts:249-279`; `deckValidation.ts` | code | `DeckState(key:)` and `DeckState.use(key)` (the app keys it by viewer); widths clamped on read; a column's places (`DeckPartState.scroll`, pruned to its history), `colorPreset` and `options` saved with it; ids, sources and sizes not validated | partial |
| 20 | Sync across devices: debounce, three-way merge, 409 retry | `deckSync.ts` | code | `snapshot()`, `onSave`, `apply()`; the transport and the merge are the app's | partial (the app's) |
| 21 | **Engagement panel**: tapping a post's likes, reposts, quotes or replies opens that screen as a panel bound to its host (`hostId`), **splitting the host panel vertically**: the post above, the list below, in the same column | `postEngagementPanels.ts`; `postEngagementGroup.tsx:25-131`; `PostEngagementProvider.bloom:13-37` | **yes** (`2-likes-split`) | `DeckState.openSplit(host:path:)`, `closeSplit`, `closeSplits`; a screen calls `@Environment(\.deckOpenSplit)("…")`; `DeckPart` (a second card) | done |
| 22 | The two cards share the column by `span 1` each, heights equal by default; the gap between them is the gutter (8); the first is never under 368/224, the engagement panel never under 128 | `postEngagementGroup.tsx:40-98` | yes (488 + 8 + 488) | weights 1 and 1; the gap; least 224 and 128 | done |
| 23 | A handle in the gap (`aria-orientation="horizontal"`, a strip 20 high, the same grip), resizable; the engagement panel at most its content (`resizeMaxHeight: 'content'`) | `postEngagementGroup.tsx:86-98`; kit `AppShellPanelLayout.tsx:525-535` | yes (strip 390 x 20 at y 490) | `DeckPartSeparator`: drag, Up/Down 16, limits | done |
| 24 | The engagement panel has its own state (open, destination, reply draft, focus nonce), is closed with an exit that ends when the layout says it did, and is not saved with the Deck nor shared between accounts | `postEngagementPanels.ts:49-157`; `PostEngagementProvider.bloom:91-106` | code | open and destination in the part (`transient`, not in the snapshot), `closeSplits()` for an account change; the draft and focus are the app's | done (the app's draft) |
| 25 | A second engagement opened shows in the same card | `postEngagementPanels.ts` | code | `openSplit` on a panel that has one replaces its screen | done |
| 26 | The two presentations: inline (splits the host) and floating (a sheet) below `md` (768; 990 for replies on a video) | `postEngagementGroup.tsx:87-99` | code | inline only: a Deck exists from 1024, where the floating form never applies; the floating form is the standard shell's | not applicable in a Deck |
| 27 | The engagement panel of a video route is horizontal (content 620 + 350) | `postEngagementGroup.tsx:39,48,64-83` | code | the app lays that route out itself | not in the Deck |
| 28 | The sidebar hides and shows with a spring and peeks at the window's edge (120 ms, radius 12) | kit `dock.ts`, `EdgeDock.tsx` | code (Mention does not use it: its sidebar has no dock) | not drawn | not in Mention |
| 29 | Per-panel error boundary with Retry | kit `error-boundary/PanelErrorBoundary.tsx`; `_layout.tsx:313,334` | code | not drawn | pending |
| 30 | Base colour per panel, from the non-premium presets (`canUseDeckColor`), a screen's own colour (a profile's) over it | `_layout.tsx:343-346`; `DeckColumn.tsx:117-148`; `lib/colorEntitlement.ts` | yes (the settings row, the panel's fill) | `Deck(colors:)` (the app's rule: Mention's `deckColors()`), `DeckPanelState.colorPreset`, the Base color row, `.colorPreset` on the panel; the lists come from `ColorPresets.bloom` | done |
| 31 | Panels on native / below `lg` | `useDeckAvailable.ts` | code | no Deck below `lg` | done |
