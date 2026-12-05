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

## 2. The main panel scrolls with the document (web)

The panel is a normal flow in the document. `html` is the scroller, so the page's scrollbar, the browser's scroll restoration on back and forward,
`scrollTo`, anchors and `:target`, find in page, the folding address bar of a phone, rubber band and pull to refresh are the browser's. Nothing is measured
or scripted for any of it.

- `#root`, the shell and the pane have `min-height` of the window (`dvh`), never a height. The shell is a grid (the sidebar column and the pane); the pane is
  a card and `overflow: clip` rounds it without making it a scroller.
- A screen the navigator draws (`.bl-navigation-screens`) is a flex column of the page: `flex: 1 0 auto`, as high as its content and at least the room the
  panel has. The ZStacks, the top-toolbar screen, the bottom-toolbar screen, the `underlaid` page and the list in it grow by flex, with no `height: 100%` chain.
- The chrome sticks to the window: the top toolbar `position: sticky; top: 0` over the content (its grid row spans the screen), the bottom toolbar (the
  composer) `position: sticky; bottom: 0`, the tab bar `position: sticky; bottom: 0`. The room the content leaves for them is the tokens it had
  (`--bl-top-toolbar-inset`, `--bl-reading-top/bottom`). The soft fades and the progressive blur are the toolbar's own layer (`::before`), so they stay on
  the window's edge as the document scrolls.
- The page with something under it (`.underlay`: the ambient) keeps it where the window is: the underlay is `sticky` with the window's height.
- The sidebar is `position: sticky; top: 0; height: 100dvh` with its own scroll inside. When the drawer of a narrow window is open the page is
  `overflow: hidden` (`html:has(.bl-chat-shell[data-open="true"])`).
- The deck (`SuggestionStack`) uses the document too: its animation timeline is `scroll(root block)`, its snap points are the root's
  (`html:has(.bl-suggestion-deck[data-has-items])`), the room it opens in is `--deck-room` (the window's `dvh`, less the card's gaps when docked) and the
  wheel glide scrolls the window.
- `onEndReached` observes a mark at the end of the list with the window as root (`root: null`) where the document scrolls and the list where it scrolls by
  itself; `.scrollPosition` is `scrollIntoView` with the row's `scroll-margin` (the room of the toolbar).

What still scrolls inside a box of its own, on purpose: the sidebar, sheets, dialogs, menus and popovers (they are boxes over the page), the composer's tile
row and a Markdown code block or table (sideways), and any `VirtualList` or `ScrollView` that is not the content of a screen (the generic `.bl-scroll`
and `.bl-vlist` keep `overflow: auto`). Only the content a screen is made of uses the document.

## 3. Checks

- `chrome-checks/gfill.mjs`: every route at 1280x800, 390x844, 390x700, 390x480 and 1280x480: the page is as high as the panel and not wider than the window,
  the bottom toolbar is at the panel's (or the window's) bottom edge, one top toolbar, at most one bottom toolbar, one chrome layer and none inside another,
  `scrollY` changes, the top toolbar stays at 0 and the bottom toolbar at the window's bottom while it scrolls, the sidebar stays, no scroller inside the panel,
  and with the drawer open the page does not scroll and the bottom toolbar holds its place.
- `chrome-checks/grestore.mjs`: back restores the scroll of the page, `history.scrollRestoration` stays `auto`.
- Jest (`layout.test.ts`, `app-chrome.test.ts`, `list-menu.test.ts`): the rules above, `data-toolbar`, Back in the toolbar that is drawn, `scrollIntoView`.
