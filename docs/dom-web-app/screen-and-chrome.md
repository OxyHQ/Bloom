# Screen and chrome model (DOM and Kotlin)

Two rules, the same on both backends: **one screen is one panel with one chrome**, and **on the web the main panel scrolls with the document**.

How the toolbars change together (Back from the router, a button by context, the folding bottom island, the docked strip) is [the toolbar contract](../toolbar-contract.md).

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

## 2. Scroll (web): the document by default, bounded panels for several

**Now (2026-12-07): one flow model in every host.** A screen is a column: toolbar, content, bottom toolbar, each as tall as it is; the bars are `sticky` at the edges of
whatever scrolls the screen, so the content passes under them and ends where the bottom bar starts. The host says only what scrolls: the window in the document, the pane in
a bounded host (`[data-bl-id="app-shell-bounded"] > .bl-chat-pane`, `.bl-deck-part`), whose frame gap is 0. No padding for a bar, no clearance, no content mask, no z-index on
the bars (the content is its own stacking context). The overlaid model below (a toolbar laid over a padded scroller, masks on the content) is history: it put the toolbar over
the scrollbar, covered the first post and left a gap above the banner (measured on the Pixel).

Two modes, told apart by the root: **document flow** is the default for a screen the navigator draws (one main panel); a root that fills the height
(`.frame(maxHeight: .full)`, `#root > .bl-fill-h`) is **bounded panels** (several panels, a split, a deck), each a viewport with its own scroll. The rules for the first
are scoped by `html:not(:has(#root > .bl-fill-h))`; the second is the unscoped rules.

### What the kit does (read, not guessed: `Bloom/src/app-shell/types.ts`, `AppShellPanels.tsx`, `screen/ScreenBase.tsx`, `progressive-blur/ProgressiveBlur.web.tsx`)

`AppShell scroll` is `document` (the web default, Mention's feed layout): the page grows the document and the browser scrolls it (scroll restoration, the address bar, anchors,
`window.scrollTo`), the in-flow sidebar is `position: sticky`, and a growing panel's frame is "a screen-tall sticky rectangle pinned where the panel starts" behind the content
(`overlaySizing: 'viewport'`). `ScreenBase` draws no reading mask in that mode (`data-bloom-reading-screen` is only set when not `document`): the edge is the toolbar's own
`ProgressiveBlur` (`backdrop-filter: blur()` under a `mask-image: linear-gradient(...)`, a layer fixed to the bar). `fixed` is one screen tall with the page owning its scroller
(Gemies' `AiChatShell` today), and there the mask is on the box that holds the scroller. The owner wants the first for one panel and the second for several.

### History and numbers (Chrome, `gab.mjs`, a long chat at 1280x330 and 390x500, content scrolled by 150 px)

| Model | Panel's top edge while scrolling | Where the edge fade is |
| --- | --- | --- |
| Production `gemies.ai` (bounded) | constant, y = 12 | a mask on the box that holds the scroller |
| Document scroll without a fixed frame (`e94bca1e4`) | moved (-351 to -138) | a mask on a document-tall box: moves with the page |
| Bounded panels (`f71bbfd2c`) | constant | a mask on the box that holds the scroller |
| Document flow with a fixed frame (now) | constant (`gscroll.mjs`: toolbar 12 and 12, composer 488 and 488, frame `fixed`) | the toolbar's own blur under a mask, fixed to the bar |

`e94bca1e4` moved because the card was in flow: it was the missing frame. Mention's production could not be measured (a Cloudflare check answers from here), so Mention's mode comes
from the kit's code.

### Document flow (the default)

- **Document:** `#root` and the shell have `min-height` of the window; `html` scrolls (the browser's bar, restoration on back, forward and reload, the folding address bar, find in page); a
  wheel anywhere scrolls it. When the drawer of a narrow window is open the page is `overflow: hidden`.
- **The frame:** the card (fill, radius, the 12 px gap) is two fixed pseudo-elements of the shell, with the rectangle in `--bl-frame-top/bottom/start/end` and its radius in `--bl-frame-radius`
  (docked: the gap on three sides and the sidebar's width on the start side; the drawer open: the card slid by the nav width; a narrow window with the drawer shut: the whole window). `::before`
  is the fill, behind the content; `::after` is a transparent hole of the same shape in a veil of the page's colour (`box-shadow: 0 0 0 100vmax var(--background)`), over the content, so nothing the
  content does outside the card shows. Nothing moves with the page; the sidebar is `position: sticky; top: 0` with its own scroll.
- **The content:** the pane is a flow (`overflow: clip`, which is not a scroller, so the sticky bars still stick), its tabs box sits between the frame's top and bottom gap, the screens and what they hold are
  flex columns of the page (`flex: 1 0 auto`), the scrollers inside them do not scroll by themselves (`overflow: visible`), and the ambient underlay is sticky with the window's height.
- **The chrome reserves its own room.** The top toolbar, the bottom toolbar (the composer) and the bare tab bar are `position: sticky` IN THE FLOW of the screen, not layers over it:
  the toolbar is the screen's first row (`order: -1`, `top: var(--bl-frame-top)`), the bottom toolbar its last (`bottom: var(--bl-frame-bottom)`), so the content starts after the one and
  ends before the other with no padding by screen, and as the page scrolls the content passes under them with the bars' blur. A screen with no bar reserves 0; a taller bar (a subtitle, an
  avatar) reserves its own height. The screen's flex layout (`display: flex`, kept under the one-chrome rules with `:where()`) replaces the grid's overlay; a top toolbar of an overlay
  screen (`.topToolbarPlacement(.overlay)`) stays a layer over the content on purpose, and with a soft edge its content starts at the bar's foot. Where the chat is declared overlay (Gemies'
  thread) its first message sits under the bar as before.
- **The shell's corner is a layer of the page's own cell, never a fixed box.** `AppShell(corner:)` (BloomUI's `GetTheAppQR`, "Scan to get the app") wraps the layout in a
  `ZStack` (`.bl-z`, one grid cell) aligned to its bottom-trailing corner; the corner's stack is `sticky` at the cell's foot. In the document the cell is as tall as the page, so the
  window's foot holds the corner while the page scrolls under it; bounded, the cell is the window. No `position: fixed`, offset or z-index: the corner keeps its room from the window's
  edges with its own padding and says where it shows (`.when(.md)`). `cornerRoom` is padding under the context column, so the column's foot (Mention's rail footer) ends above it.
- **The shell's footer is the panel's bottom toolbar, one mechanism for every shell.** `AppShell(footer:)` (Mention's and Gemies' sign-in banner) is `.bottomToolbar(footer, { placement: "overlay", foot: "bleed", scope: "panel" })`
  around the screens the main panel holds, as the original's panel `bottomBar` is the route Screen's bottom bar; there is no second way to draw it (the shell has no `bounded` fork for it). `foot: "bleed"` is the
  language's own option (Android's host reads it too): the banner pads its own foot. `scope: "panel"` says the bar belongs to the panel, not to one screen. Where it is held is the page's rule: bounded (a
  Deck panel, a compact pane) it is the last row of the host's grid over the screen, which takes both rows, so it reserves nothing and the screen's scroller ends clear of it by its measured height
  (`--bl-reading-bottom`) and `--bl-bottom-clearance` (16, the Screen's `contentClearance`); in the document it is `sticky` at the window's foot as a screen's own bar is, and the scroller keeps only the
  clearance past it.
  **The banner has the bottom edge every overlay bottom toolbar has** (no `scrollEdge`, so `auto`): the content that runs under it is masked by it, in the document (the bar's own blur layer, `::before`), a Deck's panel and the compact pane (the mask on the panel's viewport, clear under the banner's measured height, whole 48px above it) alike. `scrollEdge: "none"` made the posts show through the banner's lower part with nothing to fade them (owner, 2026-12-07). Asserted by `top-edge-scroll.test.ts` on the structures the runtime builds, through a small cascade resolver (`__tests__/cascade.ts`).

- **The chrome's room as tokens** (what the content pins to): `--bl-chrome-top` and `--bl-chrome-bottom` are the frame's gap plus the bar's height, 0 where a screen has no bar (`:where()` rules, so a
  screen that gives way, which is not a chrome, states nothing and inherits the one under the bar that is drawn). The bar's height is its own row (`--bl-reading-top` and `-bottom`, published
  by the observer that was already there, with `56px` plus the toolbar's inset as the value before it runs): the constant case needs no measure, a bar with a subtitle or an avatar is taller and the
  token follows it. A row of the content takes `top: var(--bl-chrome-top)` and sits right under the toolbar (stacked sticky); an element with an `id` or `data-bl-id` has
  `scroll-margin-block: var(--bl-chrome-top) var(--bl-chrome-bottom)`, so an anchor, `:target` and `scrollIntoView` land clear of both bars. The kit does the same: `ScreenBase` pins a document
  toolbar with `position: sticky` and publishes `--bloom-screen-viewport-top` (the reserved top) for the content's own sticky rows.
- **Kotlin, the same model:** `ChromeInsets` (`LocalChromeInsets`: `top`, `bottom`) is the room a chrome reserves; the content that scrolls takes it as content padding and the content that pins takes it as its
  sticky offset. It must also reach a body that is not a scroller (an `EmptyState` as a screen's root): the gap noted below; the DOM reserves it by the flow, Kotlin has to pad that content by the band.
- **The edge at rest:** a toolbar whose edge is `auto` (and one that says nothing) draws none at rest and the whole of it from 20px of scroll on (`design-tokens/top-edge-scroll.ts`: a scroll-driven animation of `--bl-edge-progress` on the page's scroll in this mode); a profile's banner under its toolbar at rest is the banner, with the buttons over it.
- **The edge:** not a mask on the content (in the page's coordinates, it moves with it). A top toolbar and a bottom toolbar whose edge is `softToolbar` (and the default progressive one) draw a layer of their own:
  `backdrop-filter: blur()` under `mask-image: var(--bl-progressive-edge-mask)`, fixed to the bar. The foreground masks are off in this mode. A composer that declares no edge (`.scrollEdge(.none)`: Gemies' chat
  composer) has none.
- **Where the edge starts: the window's top, always.** The toolbar's box is the effect's box (the blur and the gradient are its `::before`), so the effect starts at the top of the window,
  behind the status bar and the camera cut-out, exactly when the box does, and ends where the row ends. A toolbar at the window's top pads its box by the safe area and its title and buttons sit
  below it; a toolbar in a panel that is a gap from the edge pads by nothing (its box is already below the window's top, and the inset is not its to add). It is declarative, no toolbar measures
  anything: two inherited custom properties (`design-tokens/top-edge-inset.ts`, generated into the stylesheet) say it. `--bl-safe-top` is `body`'s `var(--bl-unconsumed-safe-top, env(safe-area-inset-top, 0px))`
  (the connection notice that draws above the app spends the inset and sets the first to 0, so nothing below owes it twice), and `--bl-top-inset` is what a toolbar here owes: `--bl-safe-top`
  for the page, and in a frame that keeps a gap `max(0px, calc(var(--bl-safe-top) - 100 * <gap>))`, the one token the frame's own margin reads (`--bl-panel-gap` for a Deck's panel and a pinned card,
  `--bl-chat-pane-gap` for the chat shell's docked page, from 768): a gap of 0 leaves the whole inset (a Deck with `deckGap(0)`, a flat page), any gap of a pixel takes all of it. The chat shell's page
  keeps the inset on a narrow window while the drawer slides it (the toolbar does not jump), a sheet or dialog, a popover and a card in the flow reset it to 0. The inset also reaches the content's
  room (`--bl-top-toolbar-inset` is 56 plus it) and the chrome token's first value. `.safeArea(false)` opts out, `.safeArea(true)` forces the device's whole safe area (`data-safe-area="off"` / `"on"`);
  the page head has `viewport-fit=cover` (`bloomc`'s `index.html`), or the browser keeps the inset at 0. Kotlin has the same rule (`ScreenChrome`: a navigation screen's toolbar starts at the window's top, a
  sheet, which sits below the status bar, does not add it again) and ignores `.safeArea()`.
- **JS:** `onEndReached` observes a mark with the window as root, `.scrollPosition` is `scrollIntoView` with the row's `scroll-margin`, a paging list (`.scrollTargetBehavior(.paging)`: Mention's Clips) is pages of the window's room under the chrome that snap the root (`[data-bl-paging]`) while it is shown, its page in front the one an observer sees cross the window's middle (a bounded pane and a sheet's body do the same with their own box, `100cqb`), the deck's animation timeline is the root's (`scroll-timeline: --bloom-deck` on `html`),
  its snap points the page's, and its wheel glide scrolls the window.

### Bounded panels (several)

A root that fills the height is the window's, and a row of panels, a column of them, a panel split in two or a deck is plain `HStack` and `VStack` of `.grow()` cells, each a Screen: its own scroller (the box that holds it carries
the soft-edge mask, so the mask is fixed to the panel) and its own bar; the document has no vertical bar. `Panels` harness (`chrome-checks/Panels-App.bloom`). Every stack keeps the scroll place of its screens by entry
(`scroll-restoration.ts`: read once when a screen is left, written when it is drawn again, in memory and in `history.state`), the document's in a single column and a panel's own box in a bounded one;
the page's stack turns the browser's restoration off (`history.scrollRestoration = 'manual'`), which only restores for the screen that is leaving. See `docs/panel-navigation.md`, Scroll.

A screen whose scroller is the window's width with a centred column inside it (`Column` harness) works in this mode: the wheel on the margins scrolls it, the bar is at the window's edge.

### Overscroll: the document does not stretch, a panel may

`html, body { overscroll-behavior: none }` (`page.css`): at the end of the page there is no rubber band (macOS, in Safari 16+ and Chrome), no glow and no pull-to-refresh on a phone. This holds in document flow too,
where the scroller IS the document, so the page does not bounce at its start or its end: the owner's request. Inside it:

- **`auto`** on `.bl-scroll` and `.bl-vlist`: a bounded panel's scroller (a deck panel, a list, a split cell) bounces natively where the browser does that for a scroller, and at its end the scroll chains to a document that does
  not stretch, so it just stops.
- **`contain`** on the docked sidebar (`.bl-chat-nav`), the menu and listbox lists and the dialog and sheet body (`.bl-dialog-body`): at its end the wheel does not go on to scroll the page behind.

Pull-to-refresh: `none` turns the browser's own off on Android Chrome (`contain` would too). `.refreshable()` on a list is the list's own gesture (`refresh.ts`): a finger dragged down at the top of
its scroller, or a trackpad's scroll up that starts there, told to the app's own indicator (`onPull`) or drawn by the standard disc, held at the chrome's foot; the page never stretches for it. Safari before 16 does not know `overscroll-behavior` and still bounces; there is no CSS-only fix and none was made with JS.

Checked in Chrome (`govs.mjs`: computed `overscroll-behavior-y` of `html`, `body`, the sidebar and the three bounded panels' scrollers) and in the unit test of the sheet (`layout.test.ts`: the rules in `page.css`,
`nodes.css`, `menu.css`, `listbox.css`, `dialog.css`). Not checked: the real bounce of macOS (Safari or Chrome with a trackpad) and pull-to-refresh on a device.

### A toolbar as wide as the column: `TopToolbar(…).frame(maxWidth:)`

A screen names its column once (`public var mainWidth: Double = 620.0`) and three things use it: the content (`.frame(maxWidth: mainWidth)` on the view inside the scroller), the top toolbar
(`TopToolbar("T").frame(maxWidth: mainWidth)`) and the bottom toolbar (`.bottomToolbar(view.frame(maxWidth: mainWidth), …)`, a plain view). `frame` joins the modifiers a `TopToolbar` takes
(`spec/language.json`; `spec.generated.rs`, `spec.generated.ts` and the Swift `nodes.generated.rs` are regenerated with the scripts), and no new token or environment value was added.
DOM: the bar's row takes `max-width` (its whole width, padding included) and `margin-inline: auto`, so a title with `.titleAlign(.center)` is centred on the column. Android:
`TopToolbar(…, modifier = Modifier.bloomFrame(maxWidth = …))` and the controls row centred in the room it is given (golden `top_toolbar_identity`, not run on a device). SwiftUI keeps the value
(the system bar owns its width).

### Gaps

- Mention's production could not be measured (Cloudflare). Document flow follows the kit's `scroll: 'document'`; `AppShell` in `claude/dom-gaps-mention` has to use it for one panel and bounded panels for a deck.
- Keys on a fresh load: in document flow they scroll the page natively; in a bounded panel a press in the window is needed first (`autofocus` would take the focus from a composer).
- The sidebar keeps its own scroller (a sidebar taller than the window scrolls inside itself, and a wheel over it scrolls it, not the page).
- Kotlin: a split panel is not verified on a device; a screen whose body is not a scroller does not keep the inset top toolbar's room (`LocalChromeInsets.top` only reaches consumers): repro
  `VStack { EmptyState("Hello").icon(.robot2) }.topToolbar(TopToolbar("T"))` as a screen's root. The DOM keeps the room (`ginset.mjs`).
- The old kit has resize handles between split cells; the DOM has none.
- `agent_avatar.kt` golden drifted with the avatars merge and is not blessed.

## 3. Checks

- `chrome-checks/gscroll.mjs`: document flow, `/c/preview-alia`, `/@pepe/details`, `/settings` at 1280x500, 1024x500 and 390x500: `html` is the scroller, a wheel at the window's edge and in the card scrolls it (`scrollY`), the frame is fixed
  and the sidebar, toolbar and composer keep their place, the bars' edge is a blur under a mask (`::before` computed), the last message clears the composer at the end.
- `chrome-checks/gtabs.mjs` (harness `Tabs-App.bloom`: five tabs in a 386 px column): the strip is the column's width and scrolls along itself, with no bar, and the selected tab's mark stays drawn.
- `chrome-checks/gchrome.mjs`: the chrome's room: at the top the first content starts after the toolbar, at the end the last content ends before the bottom toolbar, a row pinned to `--bl-chrome-top`
  sits right under the toolbar at any scroll (`/c/preview-*`, `/@pepe/details`, `/settings`, `/gemies`, `/notifications` at 1280x560 and 390x560).
- `chrome-checks/gfill.mjs`: every Gemies route at 1280x800, 390x844 and 390x700: one chrome, the composer at the window's bottom less the frame's gap, no sideways scroll, and with the drawer open the page does not scroll.
- `chrome-checks/grestore.mjs`: the browser puts the page back on back, forward and reload. `gdeck.mjs`: the deck on the document's scroll. `gtab.mjs`, `gtoolbar.mjs`: the tab bar and the title (centred on the card).
- `chrome-checks/govs.mjs`: overscroll, computed (`BASE`, and `PANELS` for the harness).
- `chrome-checks/gpanels.mjs` (harness `Panels` on :4395): bounded panels, one split in two. `gcolumn.mjs` (harness `Column` on :4397): the wide scroller, the toolbar and composer as wide as the column. `gab.mjs`, `ginset.mjs`.
- Jest (`layout.test.ts`, `app-chrome.test.ts`, `scroll-restoration.test.ts`, `list-menu.test.ts`) and the Rust tests (`dom`, `standalone_web`, `route_override`).
