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
- **Panels are bounded** (the model of `docs/dom-web-app/screen-and-chrome.md` in `claude/web-app6`, checked A/B against
  `gemies.ai`). The shell and every column are boxes the size of the visible area (the root fills the window's height,
  `.frame(maxHeight: .full)`), never a flow of the page. Each column holds a screen, a `ScrollView` or a list with its
  `.topToolbar(…)`: the screen's own `overflow: auto` is the panel's scroller, its toolbars are slots over a bounded content
  box, and the soft edge is a `mask-image` on that box, so the panel's top edge is constant while its content moves under
  it. The document does not scroll, so the sidebar, the main panel and the context panel each scroll alone. A row of
  panels, a column of them, or **one panel split in two vertically** is a plain `HStack` / `VStack` of `.grow()` cells,
  each its own screen: the split is a `VStack` of two screens in the `main` or `context` slot, with no API of its own.
  (The first version of the shell was a document flow with `sticky` columns: the mask cannot work there, a mask is painted
  in the element's own box and scrolls away with a document-tall one.)
- **Who scrolls** (`ShellScroll`, a parameter, not a second shell). A shell of one panel (no `sidebar`, no `context`) is
  `.document` by default: the root has no height of its own, the browser scrolls the page, the bottom bar is sticky, and the
  screen draws its column (`.frame(maxWidth: W)`, the same `mainWidth` on the content and the toolbars); a surface that must
  stay still is a fixed or sticky layer behind the content, never an in-flow box. Several panels (Deck, sidebar + main +
  context, a vertical split) are `.bounded` by default, and any shell can ask for it. A one-panel shell takes no column of
  its own either way. The shell holds no ZStack over the columns: the DOM lets a press through a stack laid over another
  where it holds nothing (SwiftUI hit-tests content), which took the wheel from a scroller; the drawer is pinned inside the
  column (`.position`), out of the flow. Checked with `checks/DocumentShell-App.bloom` + `shell-doc.mjs` (the wheel scrolls
  the page, the bar stays at the window's foot at 390, none from 1024), and `checks/ColumnShell-App.bloom` with web-app6's
  `gcolumn.mjs` (0 failures). This follows the coordinator's later instruction, relayed by the web-app agent (document flow for
  one panel); the earlier one was bounded only.
- **Nothing measured, nothing scripted.** On the DOM a width condition is a media query: `.when(.lg)` writes the
  variant's values as custom properties on the view and the generated stylesheet has one `!important` rule per
  breakpoint and property (`bl-v-lg-width`), in a part a page keeps only when it uses variants. On Android it is the
  window's width in dp (`Environment.windowWidthDp`, the configuration's, read in composition). `v.hidden()` and
  `v.hidden(false)` decide one `.bloomHidden(…)` (the last variant that holds wins, as on the web).

### The presentation (`ShellStyle`): position, widths, edges. Never behaviour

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
AppShell(style: .centered, sidebar: MentionNav(), main: Screen(), context: RightBar(), bar: MentionBar(), drawerOpen: $menu)
// Nilo (designed): a workspace.
AppShell(style: .workspace, sidebar: PageTree(), main: Page(), context: Comments(), drawerOpen: $menu)
    // navWidth: 280, resizable and foldable through `sidebarWidth: $width`, `sidebarFolded: $folded`
```

`.workspace` adds only two bindings (`sidebarWidth`, `sidebarFolded`) and a drag handle on the sidebar's edge
(a `pointer` drag writing the width, `touch-action: none`, clamped to `navMin…navMax`); everything else is the
base.

## What is verified, what is not

Built and measured in Chromium (`chrome-headless-shell`, `packages/bloom-ui/checks/shell-panels.mjs` over the harness
`ShellPanels-App.bloom`, run on `claude/web-app6` with this branch merged, since the bounded-panel CSS is its):
at 1280 and 1024 the sidebar (260), main (620 centered, the room left docked) and context (350) are four bounded
viewports (the context split in two, 394 + 12 + 394 high), each scrolls alone, keeps its top edge while it scrolls, has the
soft-edge mask on the box that holds its scroller, and the document does not scroll; the bottom bar is not drawn. At 390
only the main panel is drawn, with the bar at the window's foot (832 of 844) and no sidebar or context. `.docked` pins the
sidebar and the context to the window's edges, `.centered` groups them. Tests: `variants.test.ts` (jsdom),
`dom_app_shell.rs` and `kotlin_when_width.rs` (the same source emits for the DOM and for Android with no problem).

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
