# ADR 0006: One app shell, three presentations

- **Status:** accepted for `.docked` and `.centered`, which are built (2026-12-05); `.workspace` is designed here and not
  built. The owner asked for it after Mention's web port found that the shell is what blocks a pure `.bloom` app.
  Spanish summary: [0006-resumen-es.md](0006-resumen-es.md).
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

**One piece, `AppShell` (BloomUI, written in `.bloom`, `packages/bloom-ui/Sources/AppShell`), with a base every app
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

- **In the document** (`.pinned()`): the card flows with the page and its **frame stays put** behind the content: the frame is the card's
  `::before`, sticky at the window's gap and as high as the window (`100dvh` minus the two gaps), with no room in the flow (a negative
  margin), so the page scrolls over it. The card is at least a window high. A strip of the page's colour (the card's first and last child,
  sticky at the window's top and bottom) hides what the content does in the gap above and below the frame. The screens inside keep their
  sticky toolbars at `--bl-frame-top` and `--bl-frame-bottom` (the gap), with web-app6's own blur under a mask for the soft edge.
- **Bounded** (`.pinned(false)`, with `.clipped()`): the same card as a plain box that holds its screen's scroller, so the soft-edge mask
  is on the scroller's box and the card clips it to its radius. In a window narrower than `lg` the card is the main panel alone, 12 from the
  edge (a bleed card, no gap, is a later token).
- **On Android** a card is its box: `.pinned()` is dropped (the page does not scroll as a document there).

Measured in Chrome (`checks/shell-card.mjs`, harness `DocumentShell-App.bloom`, at 1280, 1024 and 390): the card's computed radius is 24px
and its margin 12px, its frame is a sticky layer of 12px / window − 24px / `z-index: -1`, the pixels of the frame and of the gap are the
panel's fill and the page's before and after scrolling 700px (the frame has not moved), and the sidebar is outside the cards. Bounded
(`checks/ShellPanels-App.bloom`, `.framed`): each panel keeps its own scroll, its top edge and the mask on its scroller's box. Not
done: the veil is a strip, not the card's shape, so content can show in the rounded corners' corner gaps; a window-narrow bleed card; Gemies
swapping its fixed frame for `Card.pinned()` (it reads the shared tokens; its shell keeps its own fixed frame).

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
and `drawerOpen` (the compact drawer's binding). A case a style does not cover is a slot's content or a new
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
