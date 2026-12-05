# Screen and chrome model (DOM and Kotlin)

Two rules, the same on both backends: **one screen is one panel with one chrome**, and **on the web the main panel scrolls with the document**.

## 1. One screen, one chrome

A screen is a single panel. It has one top toolbar, one bottom toolbar (a composer) and, where the app has tabs, the tab bar. A view that declares a
toolbar of its own (`.topToolbar(...)`) inside the view of another screen (a screen that wraps what it shows to give a fallback its Back) does not make a
second panel and does not stack a second bar: one of the two bars is the screen's and the other draws nothing.

### Kotlin (`ScreenChrome`, `Chrome.kt`)

`LocalInnerTopToolbar` is a flag the chrome gives the screens within it. A chrome with a toolbar of its own that sits inside another chrome raises it, and
the outer chrome stops drawing its default toolbar (`drawsTopToolbar = !innerToolbar.value`) while it keeps the room the toolbar reserved. A chrome with no
toolbar of its own (a bottom toolbar around a thread) lets the flag reach the one that has one. The back button is the inner toolbar's, which a pushed screen
has (`LocalBackHidden` in `toolbar-title` for `navigationBarBackButtonHidden`).

### DOM (`nodes.css`, `top-toolbar.ts`, `navigator.ts`)

The DOM does the same with data and CSS, no measuring:

- The screen says what its toolbar has: `data-toolbar` on `.bl-top-toolbar-screen` is `none` (nothing to draw), `back` (only the Back the navigator gives a
  pushed screen) or `content` (a title, a control or a visual of its own). It is set where the toolbar's content changes (`top-toolbar.ts`).
- Which bar stays, in `nodes.css` (selector `.bl-top-toolbar-screen[data-toolbar=...]`): a bar with content stays over one that has only Back or nothing; when
  both have the same the inner one stays (Compose's inner toolbar replaces the default one). The screen that does not stay draws no toolbar and its box and
  its viewport are `display: contents`, and so are the ZStacks that only hold one screen. The box that is left is the navigator's screen and has its height.
- Back belongs to the one that is drawn. The navigator does not look for the screen's root toolbar (`giveBack` is gone): it provides `navigationBack` in the
  environment (`environment.ts`) while it draws a screen pushed over another, and every top toolbar built there takes it (`attachTopToolbar`, `onBack`).
  `.navigationBarBackButtonHidden()` marks the screen (`data-no-back`) and `[data-no-back] .bl-top-toolbar-back` is not drawn.
- The chrome-layer count of a screen is therefore 1: `gfill.mjs` counts `.bl-top-toolbar-screen` that are not `display: contents` and fails on a layer
  inside another.

Measured at 390x844 (`gcount.mjs`: elements of the panel, those with a box, chrome layers, top toolbars drawn), before and after:

| Route | Elements | Boxes | Layers | Top toolbars drawn |
| --- | --- | --- | --- | --- |
| `/@pepe`, `/@mira` | 348 to 358 | to 336 | 3 to 1 | 2 to 1 |
| `/@pepe/details` | 196 to 201 | to 194 | 2 to 1 | 2 to 1 |
| `/c/preview-alia` | 300 to 310 | to 292 | 2 to 1 | 1 to 1 |
| `/c/preview-group` | 397 to 407 | to 389 | 2 to 1 | 1 to 1 |
| `/` | 295 to 295 | to 285 | 2 to 1 | 1 to 1 |
| `/gemies` | 265 to 265 | to 250 | 2 to 1 | 1 to 1 |

Honest reading: the layers fell (3 to 1, 2 to 1) and the toolbars drawn fell (2 to 1), and the wrappers that gave way no longer lay out a box (they are
`display: contents`: 11 of them on `/@pepe`), but the element count did not fall: it rose by 5 per toolbar that is not drawn, because the navigator now
gives Back to every toolbar built in a pushed screen (a button, its label, its icon, an svg and a path), and a toolbar that gives way keeps its Back in the
tree. Whether a toolbar will be the drawn one is decided by CSS from what the screen holds, so the DOM cannot skip it without measuring; the elements go away
only when the app stops wrapping screens in screens (below). The count of boxes before was not recorded.

### What the app should change

`Catalog/GemieByHandle.bloom` wraps the screens it picks in a ZStack and gives the whole a `.topToolbar(TopToolbar("").titleAppearance(.plain))` "so the
skeleton and the not-here screen have the back button". That makes a screen (the ZStack with its toolbar) around screens that declare their own toolbar and
composer (`GemieChatScreen`, `AgentDetailScreen`, `AliaScreen`). The DOM and Kotlin now draw one bar for it, but the structure is wrong: give those two
states (`CatalogSkeletonRows`, `EmptyState`) their own `.topToolbar` and leave the ZStack without one. Repro: `/@pepe` before this change drew three toolbars
(an empty one, the chat's at y 56 under the wrapper's Back toolbar at y 0) and left 190 px of the page empty under the composer.

## 2. Panels are bounded viewports (web)

Two rules were tried and one kept. **A (document scroll):** the panel is a flow in the page and `html` scrolls, with sticky bars. **B (bounded panels):** every panel
is a viewport of fixed height and the content scrolls inside it, as production does. A/B against production (`gemies.ai`, Chrome, `gab.mjs`; a long chat at
1280x330 and 390x500, content scrolled by 150 px):

| | Panel's top edge while the content scrolls | Soft-edge mask | Document |
| --- | --- | --- | --- |
| Production (`gemies.ai`) | constant, y = 12 | on the box that holds the scroller | `scrollHeight` = window, `scrollY` = 0 |
| A, document scroll (`e94bca1e4`) | **moves** (-351 to -138, -254 to -150) | on a box that is as tall as the document and scrolls away with it | scrolls |
| B, bounded (kept) | constant, y = 12 (and 0 on a phone) | on the box that holds the scroller; its top is the panel's | `scrollHeight` = window, `scrollY` = 0 |

The mask cannot work with A: a mask is painted in the element's own box, so on a document-tall element it scrolls with the content, and CSS has no fixed
mask. Production's own code says the same: Bloom's `ScreenBase` only sets `data-bloom-reading-screen` (the box the reading mask is on) when the screen is not in
`document` flow, and Gemies' shell is declared bounded ("every panel fills the height and scrolls its own content", `AiChatShell` without `scroll="document"`).

### The mechanism in production (read from the old kit, `Bloom/src`)

1. The shell and every panel are flex boxes with `flex: 1; min-height: 0`: a bounded panel's box IS the visible area (`AppShellPanels` "a bounded panel's box IS
   the visible area"), from the window down; `AiChatShell` passes `flow: 'bounded'` and `scroll="fixed"`.
2. Each panel is a Screen: a column whose top toolbar and bottom toolbar are slots over the content (`ScreenBase`, `data-bloom-reading-slot`), and whose
   `ContentHost` (`data-bloom-reading-content`, `flex-grow: 1; flex-basis: 0`) is the bounded box that holds the scroller.
3. The soft edge is a CSS `mask-image` on that box (`readingEdgeStyles`: a top and a bottom `linear-gradient`, `mask-composite: intersect`): fixed to the panel,
   the content moves under it.
4. The panel's scroller is the panel's own `overflow-y: auto` (`AppShellPanelLayout`'s scroll host), so several panels, side by side or stacked, scroll alone.
5. A panel split in two vertically is `group: { axis: 'vertical', panels }` (or panels sharing a `stack` id), each cell a flex weight (`span`) with its own Screen,
   so its own scroller, mask and chrome. The old kit also has resize handles between cells (`use-panel-resize`); the DOM has none yet.

### The DOM (what changed to match it)

- The shell keeps the window's height (`#root:has(> .bl-chat-shell)`), the pane and its screens are `height: 100%` boxes, and the scroller inside is the screen's
  content (`.bl-scroll`, `.bl-vlist`, `overflow: auto`) whose parent holds the mask. A stack that holds a scroll region gives way (`flex-shrink: 1; min-height: 0`)
  so a long list never pushes the panel's foot off the window.
- A root that fills the height (`.frame(maxHeight: .full)`) is the window's height (`#root:has(> .bl-fill-h)`), so a row of panels, a column of them, or a panel split
  in two is plain `HStack` and `VStack` of `.grow()` cells, each a Screen: `Panels` harness (`chrome-checks/Panels-App.bloom`) is an HStack of A and a VStack of B and C.
  The split needs no API of its own: `AppShell`'s `main` and `context` slots hold any view, so a context panel split in two is a `VStack` of two Screens there.
- What is lost against A, said plainly: the browser's own scrollbar of the page, the address bar of a phone folding away as the page scrolls, and the browser's
  scroll restoration. Production has none of the three either (its panel scrolls inside the window).
- Scroll restoration, replaced declaratively (`scroll-restoration.ts`): the navigator keeps the place of each screen by the route that draws it. It is read once when
  a screen is left (push, replace, back, tab change; the `popstate` is the event) and written once when the screen is drawn again; it is kept in memory for the
  session and in `history.state` (`bloomScroll`, written on `pagehide`) so a reload comes back to it. Nothing listens to scroll and nothing is measured while it moves.

What still scrolls inside a box of its own, as before: sheets, dialogs, menus, the sidebar, the composer's tile row and a Markdown code block or table (sideways).

### One main panel: the scroller is the window's width

The owner's rule for a single main panel (a centred column on a wide screen): the wheel, the trackpad and the keys scroll the panel with the pointer anywhere in the window
(the margins at the sides included), the scrollbar is at the window's edge, the column stays centred, the panel does not move and the soft-edge mask works. Evidence:

- **Kit, `AppShell` `scroll`** (`app-shell/types.ts`): `document` (the web default; Mention's feed layout) lets the browser scroll the page with the in-flow sidebar `position: sticky`
  and the panel's frame "a screen-tall sticky rectangle" (`AppShellPanels`); `fixed` (Gemies' chat shell, `AiChatShell`) is exactly one screen tall with the page owning its scroller.
  In `document` flow `ScreenBase` draws no reading mask (`data-bloom-reading-screen` only when not `document`): the toolbar's progressive blur is its only edge.
- **Live, `gemies.ai`** (Chrome, `gprod3.mjs`, 1280x330): the panel's scroller is the card (x 260..1268), its bar is hidden (`scrollbar-width: none`, a custom bar inside), a wheel
  with the pointer on the right margin (x=1275) leaves it where it was and a wheel on the sidebar scrolls the sidebar: production's Gemies does not do this either. Mention's
  production is behind a Cloudflare check from here (`mention.earth` answers a challenge page), so it could not be measured.
- **Decision:** the hypothesis holds and it is the model the DOM already has at the Screen level. The scroller of a Screen that is not inside a card is the window's width
  (`left` 0, `right` = `innerWidth`: the scrollbar is at the window's edge), the column is inside it (`.frame(maxWidth:)`, centred by `margin-inline: auto`), the
  toolbar is a sibling over it and the mask is on the box that holds the scroller. Measured on the harness `Column` (`gcolumn.mjs`, 1280x800, 1024x768 and 390x844): the wheel on
  the left and right margin and on the column scrolls the panel, after a press in the window PageUp, PageDown, Space and the arrows do too, `scrollY` stays 0, the document has no
  bar, the panel's and the toolbar's top edge are constant, and the mask is a vertical fade on the window-wide box (the same across the width, so nothing odd shows in the margins).
  With several panels (`gpanels.mjs`) the document has no vertical bar and each panel has its own scroll.
- **Not the document scroller:** `html` as the scroller moves the panel or leaves the mask on a box as tall as the page (the A/B above), so a full-width bounded box is used instead.
- **Keys before any press:** on a fresh load, with the focus nowhere, the keys go to the document, which does not scroll; one press anywhere in the window (a margin too) makes the
  scroller the keyboard target. `tabindex="-1"` makes a press focus it, but only a press; `autofocus` would fix a fresh load and would take the focus from the composer (the scroller comes first in the document, and CSS cannot choose between them), so neither is set. This is the limit.

Limits found while trying the shell layout (sidebar | column | context) as overlays over such a scroller (harness not kept): an overlay at the window's edge covers the scrollbar
(a shell's columns must sit inside a group narrower than the window, as Mention's `.centered` does), an overlay needs `.allowsHitTesting(false)` for the wheel to reach the
scroller under it (its controls then need their own hit testing), and a mask on a scroller that holds the sidebar would fade it too.

### A toolbar as wide as the column: `TopToolbar(…).frame(maxWidth:)`

A screen names its column once (`public var mainWidth: Double = 620.0`) and three things use it: the content (`.frame(maxWidth: mainWidth)` on the view inside the scroller), the top toolbar
(`TopToolbar("T").frame(maxWidth: mainWidth)`) and the bottom toolbar (`.bottomToolbar(view.frame(maxWidth: mainWidth), …)`, which is a plain view). That is the whole API: `frame` joins the
modifiers a `TopToolbar` takes (`spec/language.json`, `topToolbar`; the tables, `spec.generated.rs`, `spec.generated.ts` and the Swift `nodes.generated.rs` are regenerated with the scripts, not by hand),
and no new token or environment value was added; a shared width in the environment would have been one more concept for the same one number.

- **DOM:** the bar's row takes `max-width` (its whole width, padding included: `box-sizing: border-box`) and `margin-inline: auto`, so the controls and the title sit in the column and a title with
  `.titleAlign(.center)` is centred on the column, not on the window; the bar's blur and fade still span the scroller. A value that changes is followed; without one the row is as it was.
- **Android:** `TopToolbar(…, modifier = Modifier.bloomFrame(maxWidth = …))`, and the bar's controls row is centred in the room it is given (`wrapContentWidth` before the modifier, which changes nothing
  without one). Golden: `top_toolbar_identity` (`Column`), `kotlin_top_toolbar_identity.rs`. Not run on a device here.
- **SwiftUI:** `TopToolbar.bloomFrame` keeps the width and does not apply it: the system navigation bar owns its width. It compiles to the same surface; iOS is not a priority.
- **Checks:** `gcolumn.mjs` (harness `Column`, 1280x800, 1024x768, 390x844): the bar's row is the column's box (`left` and `right`), the title's centre is the column's centre, the composer is the column's box;
  jest `app-chrome.test.ts` (the row's width, following a value, none without one).

### Gemies' card bleeds to the window's edge

The card (`.bl-chat-pane`: fill, radius, the 12 px gap) stays a decoration and the screens inside it reach the window's edge on its gap side (`--bl-pane-bleed`, set on the docked card
to the gap): the tabs box takes the gap as a negative end margin, so the scroller is as wide as the card plus the gap and its scrollbar is at the window's edge; what is drawn over it
(the toolbars, the room the content keeps, the ambient under it) takes the gap back as an end margin, so it stays inside the card; the card's rounding is a `clip-path` that is open on
that side (`overflow: clip` would cut the bleed). The screens box no longer scrolls (`overflow: clip`): it used to scroll by the composer's glow spilling past its foot, and a wheel
at a scroller's end chained into it. Measured (`gedge.mjs`, `/c/preview-alia`, `/@pepe/details`, `/settings` at 1280x500, 1024x500 and 390x500): the scroller's right edge is the window's
(1280 of 1280, the card ends at 1268), the content ends inside the card, a wheel at x = innerWidth - 5 scrolls the panel, the panel does not move. Before, on the same routes, the scroller ended at
1268 and the same wheel did nothing. The sidebar is a column of its own outside the scroller (its own scroller), so the mask never reaches it.

### Gaps

- The 12 px strips above and below Gemies' card (the card's top and bottom gap) are not part of the scroller: a wheel there does nothing. The scroller's box is the card's height; reaching the window's
  top and bottom would also move the toolbar, the composer and the mask's room by the gap (`--bl-reading-top` is the toolbar's height from the scroller's top).
- `AppShell` in `claude/dom-gaps-mention` is a document-flow shell (`.sticky()` columns, `minHeight: .full`): it has to be bounded (`height` of the window on its columns, each
  column's content a Screen with its own scroller) to match this model and production.
- Kotlin: a split panel (`VStack` of two Screens with `.grow()`) is not verified on a device; a `ScreenChrome` per cell should do it, no repro run.
- Kotlin: a screen whose body is not a scroller does not keep the inset top toolbar's room (`LocalChromeInsets.top` only reaches those that consume it). Repro:
  `VStack { EmptyState("Hello").icon(.robot2) }.topToolbar(TopToolbar("T"))` as a screen's root: the icon and title are under the bar. The DOM keeps the room
  (the viewport is the grid's second row; `ginset.mjs`, `Inset` harness). The fix is in `ScreenChromeBody` (`Chrome.kt`): pad the content by the band when
  nothing in it reads the inset, without padding scrolls twice; not done, no device test here.

## 3. Checks

- `chrome-checks/gfill.mjs`: every route at 1280x800, 390x844 and 390x700 (and with the drawer open): the document does not scroll, the bottom toolbar is at the panel's bottom
  edge, one top toolbar, one chrome layer, the panel's and toolbars' top edges are constant while the content scrolls, the soft-edge mask is on the box that holds the
  scroller (its top does not move), the sidebar does not move.
- `chrome-checks/gpanels.mjs` (harness `Panels` on :4395): two panels side by side, one split in two; at 1280x800, 390x844 and 390x700 each is a bounded viewport, scrolls alone,
  keeps its top edge, and has the mask on the box that holds its scroller.
- `chrome-checks/gedge.mjs`: Gemies' card bleeds to the window's edge (above).
- `chrome-checks/gcolumn.mjs` (harness `Column` on :4397): one main panel, the scroller as wide as the window: wheel on the margins, the keys, the bar at the edge, the panel still, the mask.
- `chrome-checks/grestore.mjs`: back, forward and reload put a panel back where it was left. `gab.mjs`: the A/B numbers above. `ginset.mjs`: the inset room.
- Jest (`layout.test.ts`, `app-chrome.test.ts`, `scroll-restoration.test.ts`): the rules above, `data-toolbar`, Back in the toolbar that is drawn, the place of a screen.
