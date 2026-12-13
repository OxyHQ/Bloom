# ADR 0008: One app shell, three presentations

- **Status:** accepted for `.docked` and `.centered`, which are built (2026-12-05); `.workspace` is designed here and not
  built. The owner asked for it after Mention's web port found that the shell is what blocks a pure `.bloom` app.
  Spanish summary: [0008-resumen-es.md](0008-resumen-es.md).
- **Builds on:** [ADR 0004](0004-leaving-react.md) (the DOM renderer, the shell without React).
- **Question:** Gemies, Mention and Nilo each need a shell (navigation, panels, bottom bar, drawer). How is it one
  piece that works on the DOM and on Android, with no layout code in the apps?

## What was there

The language already names the pieces: `AppLayout(navigator)` with `.panels`, `.destinations`, `.sidebar`,
`.navFrom`, `Panel().width().hideBelow()`, `Destination().icon()`. They are Bloom's React `AppShell` behind a type
the React renderer reads; the DOM and Kotlin do not draw them (`AppLayout` is "outside an island" on Kotlin), and the
DOM had no `.when(…)` either, though the spec has had width variants since 2.0. Gemies' web got by with
`AiChatShell`, which docks at one fixed width (768).

## Decision

**One piece, `AppShell` (BloomUI, written in `.bloom`, `ui/Sources/AppShell`), with a base every app
shares, a presentation each chooses, and slots for the rest.** It is `.bloom`, so the DOM and Android compile the same
source; its conditions are `.when(.lg) { v in … }`.

### The base (the same in every style)

- **Size classes by token.** Compact is narrower than `lg` (1024, Bloom's rung); regular and wide are `lg` and over.
  Compact is the main panel alone, the **bottom bar** and the sidebar as a **drawer**. Regular and wide are the sidebar
  docked in flow, the main panel and the optional context panel, and **no bottom bar**: the tabs exist only in
  compact. A destination list is declared once (the `sidebar` slot's rows and the `bar` slot's tabs read it).
- **One screen is one panel is one chrome.** The shell holds the screens; each screen's own toolbar is the only header.
- **Who scrolls** (`ShellScroll`, a parameter, not a second shell; the model of `docs/dom-web-app/screen-and-chrome.md` in
  `claude/web-app6`, now merged here). **One main panel is `.document`, the default**: the root has no height of its own,
  the browser scrolls the page (its bar, scroll restoration, the wheel anywhere), the sidebar and the context panel are
  `sticky` columns at the top of the page beside the main panel, and the compact bottom bar is sticky at the window's foot.
  The screens the navigator draws carry their own sticky toolbars and blur (web-app6's rules, scoped to `.bl-navigation-screens`).
  **Several main panels (a Deck, a split) ask for `.bounded`**: the root fills the window's height (`.frame(maxHeight: .full)`),
  each column is a bounded cell holding a screen with its own scroller, top edge and soft-edge mask, a split is a `VStack` of
  two screens, and the document has no vertical bar. (Two earlier versions were wrong: sticky columns with `minHeight: .full`
  and a mask on a document-tall box, and bounded-only. The mask cannot work on a box that scrolls with the page.)
  The shell holds no ZStack over the columns: the DOM lets a press through a stack laid over another where it holds nothing
  (SwiftUI hit-tests content), which took the wheel from a scroller; the drawer is pinned inside the column (`.position`).
- **Nothing measured, nothing scripted.** On the DOM a width condition is a media query: `.when(.lg)` writes the
  variant's values as custom properties on the view and the generated stylesheet has one `!important` rule per
  breakpoint and property (`bl-v-lg-width`), in a part a page keeps only when it uses variants. On Android it is the
  window's width in dp (`Environment.windowWidthDp`, the configuration's, read in composition). `v.hidden()` and
  `v.hidden(false)` decide one `.bloomHidden(…)` (the last variant that holds wins, as on the web).

### The panels as cards (`ShellPresentation`: `.flat` | `.framed`, the kit's `presentation`)

`.framed` draws each panel (`main`, `context`, each panel of a Deck) as a **card**: the page's fill, 24 round, 12 from the window's edge,
the sidebar outside the cards, as Mention's `AppShell` (`layout: feed`, `presentation: framed`) and Gemies' pane. `.flat` is the plain
columns. Both work with `.docked` and `.centered`, and with `.document` and `.bounded`. The piece is `Card(…).pinned()` (a spec own
modifier of `Card`), the DOM's `.bl-card-panel`; its paint is `:root`'s `--bl-panel-fill`, `--bl-panel-radius` and `--bl-panel-gap`, **the
same tokens Gemies' `.bl-chat-shell` now reads**, so the two shells draw one card.

- **In the document** (`.pinned()`): the card flows with the page and its **frame stays put** behind the content. The frame is ONE piece for every
  shell (`card-frame.ts`, `.bl-card-pinned` in `nodes.css`): the card's `::before`, sticky at the window's gap and as high as the window (`100dvh` minus
  the two gaps) with no room in the flow (a negative margin), and over the content the **veil**, the card's first child: the same rounded rectangle as a
  hole in a veil of the page's colour (`box-shadow: 0 0 0 100vmax var(--background)`, clipped to the card's own box by `overflow: clip`, so a row of cards does not
  veil one another). What scrolls past the frame is cut by the curve at the corners and in the gap, at any scroll. The screens inside keep their sticky toolbars at
  `--bl-frame-top` and `--bl-frame-bottom` (the gap), with web-app6's own blur under a mask for the soft edge. **Gemies' pane is this same piece**: the chat shell
  pins its pane (`pinFrame(pane, true)`) and its old pair of fixed pseudo-elements (`.bl-chat-shell::before` and `::after`, with the frame's variables) is deleted: one
  frame, not two. The pane's gap and radius are the shell's state (`--bl-panel-gap`, `--bl-card-radius` on the pane: 0 on a narrow window with the drawer shut, 12 and 24
  with it open or from 768).
- **Bounded** (`.pinned(false)`, with `.clipped()`): the same card as a plain box that holds its screen's scroller, so the soft-edge mask
  is on the scroller's box and the card clips it to its radius. In a window narrower than `lg` the card is the main panel alone, 12 from the
  edge (a bleed card, no gap, is a later token).
- **On Android** a card is its box: `.pinned()` is dropped (the page does not scroll as a document there).

Measured in Chrome (`checks/shell-card.mjs`, harness `DocumentShell-App.bloom`, and `checks/mcorners.mjs` on Mention's own page, at 1280, 1024 and 390, scrolled): the card's
radius is 24px and its margin 12px, the veil has the same radius, the four corners (3 px inside the card's rectangle) are the page's colour at two scroll positions (the
content is cut by the curve), the toolbar is inside the card's box, its blur and its mask are there, the frame and the gap are the same pixels before and after scrolling, and
the sidebar is outside the cards. Gemies, built with this branch from its web scratch copy (`docs/dom-web-app`'s patch, v93): `gscroll` 57 of 57, `gfill` 188 of 188 and
`gdeep` 24 of 24, the counts it had before the change, and its screenshots at 1280, 1024 and 390 scrolled differ in 9, 32 and 0 samples of 640 000 (curve antialiasing). Two
of those checks read the old mechanism (`gscroll` the fixed `::before` of the shell, `gfill` the gap variable of the shell) and now read the pane's. Bounded
(`checks/ShellPanels-App.bloom`, `.framed`): each panel keeps its own scroll, its top edge and the mask on its scroller's box. Not done: a window-narrow bleed card (a compact card is the
whole width with its radius), and the bounded card is still its own small rule set (`.bl-card-panel`; Gemies' bounded pane keeps its slide and dock rules) over the same `--bl-panel-*` tokens.

### The presentation of position and width (`ShellStyle`): position, widths, edges. Never behaviour

| | `.docked` (Gemies, built) | `.centered` (Mention, built) | `.workspace` (Nilo, designed) |
| --- | --- | --- | --- |
| Navigation | docked to the window's edge, full height | a column of the centred group, no edge, no hairline | wide sidebar with a page tree, resizable and foldable |
| Main | takes the room left | its own width (`mainWidth`, 620), up to it | the content area, fills; reading width capped by the page |
| Context | at the window's other edge | in the group (`contextWidth`, 350) | optional inspector, resizable |
| Group | the window | `navWidth + mainWidth + contextWidth + gaps`, centred | the window |
| Panels | each a bounded screen with its own scroll, the same in every style | | |
| Compact | identical in every style: main, bar, drawer | | |

Tokens are the app's, points with Bloom's defaults: `navWidth` 260, `mainWidth` 620, `contextWidth` 350, `gap`.
Deck mode (Mention's columns, one per panel) is the `main` slot being several columns (`HStack`), not a fourth style.

### The slots (the extension point, no fork)

`sidebar` (a `Sidebar`, Gemies' `DrawerChrome`, a page tree), `main` (the routed screen), `context`, `bar`,
`topBar` (a toolbar across the window above the sidebar and the panels from `md`: Accounts' mark, Ask Alia and account control; the
first row of a column as tall as the window, the shell bounded in the room under it, so the toolbar never moves, the sidebar fills that room
and no more, and each panel scrolls its own screen while the page does not: pure flow, nothing sticky or measured; not drawn below `md`,
where the screens' toolbars hold them and the page is the document) and `drawerOpen` (the compact drawer's
binding). A case a style does not cover is a slot's content or a new
`ShellStyle` case, never a second shell.

```bloom
// Gemies: docked.
AppShell(style: .docked, sidebar: GemiesDrawer(), main: Screen(), bar: Tabs(), drawerOpen: $menu)
// Mention: centred, with its right panel.
AppShell(style: .centered, presentation: .framed, sidebar: MentionNav(), main: Screen(), context: RightBar(), bar: MentionBar(), drawerOpen: $menu)
// Nilo (designed): a workspace.
AppShell(style: .workspace, sidebar: PageTree(), main: Page(), context: Comments(), drawerOpen: $menu)
    // navWidth: 280, resizable and foldable through `sidebarWidth: $width`, `sidebarFolded: $folded`
```

`.workspace` adds only two bindings (`sidebarWidth`, `sidebarFolded`) and a drag handle on the sidebar's edge
(a `pointer` drag writing the width, `touch-action: none`, clamped to `navMin…navMax`); everything else is the
base.

## What is verified, what is not

Built and measured in Chromium (`chrome-headless-shell`) on this branch merged with `claude/web-app6` @2adb39c03:
`.document` with a sidebar, main and context (`checks/DocumentShell-App.bloom`, `shell-doc.mjs`): the wheel scrolls the page
anywhere (the margin too), the sidebar and the context panel keep their top (sticky) while it scrolls, no bottom bar from 1024,
and at 390 only the main panel with the bar sticky at the window's foot (832 of 844). `.bounded` (`checks/ShellPanels-App.bloom`,
`shell-panels.mjs`, at 1280, 1024 and 390, `.docked` and `.centered`): the sidebar (260), main and the context split in two are
bounded viewports that scroll alone, keep their top edge, carry the soft-edge mask on the box that holds their scroller, and the
document does not scroll. A single screen that draws its own window-wide scroller (`checks/ColumnShell-App.bloom`) passes
web-app6's `gcolumn.mjs` (0 failures). Tests: `variants.test.ts` (jsdom), `dom_app_shell.rs` and `kotlin_when_width.rs`.
`gscroll.mjs` is not run: it opens Gemies' routes (`.bl-chat-shell`), and no Gemies build was made here.

**Gaps of the document mode.** A sticky side column taller than the window cannot scroll inside itself: that needs a length
for the window's height (`.frame(maxHeight: .screen)`, `100dvh` on the web, the window's height on Android), which the language
does not have (`spec.scales.length` is `full`, the fractions, `fit`, `auto`), so a slot taller than the window must fit it.
The same length would let the drawer be a sticky layer of the window's height: today it is absolute in the shell, right with
the page at its top and not after the page has scrolled (web-app6's chat shell locks the page's scroll while its drawer is
open; the generic shell does not yet). The sticky frame behind the content (a card) is Gemies' `AiChatShell`'s, and a
`.centered` shell has none.

**Resize handles between cells: not built.** The old kit has them (`use-panel-resize`); the DOM has none. CSS alone does
not do it cleanly: `resize: horizontal` draws the browser's grip at a box's bottom-right corner, not on the divider between
two cells, has no keyboard and no minimum or maximum in tokens, and cannot write the width back to the app (`sidebarWidth`,
the binding `.workspace` needs). What it takes, in order: a `role="separator"` between cells (`aria-orientation`,
`aria-valuenow/min/max`, focusable); a `pointerdown` that reads the cell's width once and writes `--bl-panel-w` from the
pointer's movement until `pointerup` (no measuring while it moves, `touch-action: none`), clamped by `navMin…navMax`
tokens; Arrow, Home and End on the separator; the width written to the binding. That is the `.workspace` work.

Not done (open, in order):

1. `main` as the app's navigator. A `NavigationStack` inside a view is not drawn on the DOM yet (the DOM's navigator is
   the page's root), so Gemies and Mention need their route table in `main` before they drop their own layout. This is
   the first thing to build next; `AppShell` itself needs no change.
2. Destinations declared once: a `Destination` list as values the `sidebar` and `bar` slots read (rows and tabs with
   icons by token, badges); `Destination.icon` takes a glyph token in `.bloom`, not a TypeScript component.
3. The `reveal` drawer (the content slides) and the drawer's focus trap and Escape (the overlay drawer is drawn).
4. `hideBelow 990`: Mention's own switch is 990, Bloom's rungs are 640, 768, 1024. An app breakpoint is a
   `defineTokens({ breakpoint })` entry once `.when` reads app tokens; until then Mention uses `lg`.
5. Android: the runtime change (`Environment.windowWidthDp`, `Modifier.bloomHidden`) is covered by emission tests only; not run
   on a device.
6. `.workspace`, with its resize handles (above). On Android a split panel (a `VStack` of two screens) and the screens' scroll
   per column are not verified on a device.

## Consequences

Gemies' `AiChatShell` becomes `AppShell(style: .docked)` once item 1 lands (its 768 fixed docking becomes the `lg`
rung: a product decision to confirm). The legacy `AppLayout`/`Panel`/`Destination` surface stays for the React
renderer and is not drawn by the DOM or Kotlin: the `.bloom` apps use `AppShell`.
