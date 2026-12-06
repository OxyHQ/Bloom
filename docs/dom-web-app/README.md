# The DOM renderer draws Gemies' web app (branch `claude/web-app6`, 2026-12)

`claude/web-app6` is `origin/main` with `claude/avatars`, `claude/frame-fraction` and `claude/chrome-match` merged, this branch's own commits on them and the two commits of `claude/route-override`; before the rebase it was `claude/web-app5`, which was `claude/web-app3` merged with `claude/chrome-match`, `claude/avatars`, `claude/composer-islands` and `claude/frame-fraction`. It builds
Gemies (`claude/gemies-native-next`, checked at v79, v84, v87 and v90 `9cd24dd9c`) for the web from the same `.bloom` sources as Android, with
`bloom build web --renderer dom`. This is what it changed in the DOM renderer (`packages/bloom-language/src/dom`, `crates/lang/src/emit/dom.rs`,
`crates/bloomc`), the app patches the web still needs, and the Chrome checks that pin it.

## DOM changes

| Area | Change | Where |
| --- | --- | --- |
| Top toolbar | A centred title is centred over the toolbar, not between its sides (three equal `1fr` columns, nothing measured); the controls hang from the first 56 px line. | `top-toolbar.ts`, `nodes.css` |
| Top toolbar | `.subtitle(…)` is the title's second line in the same capsule (a handle, a conversation's state): small, muted, plain. | `top-toolbar.ts`, `nodes.css` |
| Top toolbar | The overlay placement set on the content holds when `.underlay` wrapped it first; the list runs under the toolbar from the panel's top. | `top-toolbar.ts` |
| Title action | A title that is a button takes the pointer back from the toolbar strip (`pointer-events`), and a computed label (`$r(...)`, a function) is the button's name, not its action. | `nodes.css`, `top-toolbar.ts` |
| Scroll edge | `.scrollEdge(.softToolbar)`: the 17-stop smoothstep over the 56 px above a toolbar's foot (top) or top (bottom), any pointer; a toolbar with it floats over its list whatever the placement says, and the list starts below the toolbar's real height. | `nodes.css` |
| Chat shell | `sidebarCollapsed` / `collapsedSidebarWidth` in the options fold the docked sidebar (animated column, `inert` while folded). | `chat-shell.ts`, `nodes.css` |
| Modifiers | `.onHover` (pointer over, or focus inside; never a touch), `.allowsHitTesting`; a right click runs `.onLongPress`; a child that grows marks itself (`data-grows`) so its stack fills the column and also gives way (a bubble capped at `"4/5"` is 4/5 of the room there is). | `modifiers.ts`, `nodes.css`, `emit/dom.rs` |
| Markdown | A code block or table scrolls in its own box and does not widen its container (`contain: inline-size`); images are `max-width: 100%`. | `nodes.css` |
| Composer | The focus composer stays open while a menu of its own holds the focus, takes the focus back when it closes, hands its openness to the composer that replaces it, folds on Escape. | `composer.ts`, `nodes.css` |
| Deck | The opening is the browser's own smooth scroll to the stage's snap point (instant under reduced motion), nothing measured or scripted per frame. | `app-nodes.ts` |
| Typing bubble | A pill inside its node, so the node's `.padding` is room around it. | `chat.ts`, `nodes.css` |
| Lists | A `VirtualList` built inside a reactive child no longer rebuilds itself for ever; a flush that runs 200000 computations throws instead of freezing the tab. | `list.ts`, `reactive.ts` |
| Sections | A settings section fills its column; a ZStack that holds screens, and a page with an underlay, fill the cell they are in like a screen does (a chat or a gemie's page was drawn in its column's width, or as tall as its content). | `nodes.css` |
| `defineTokens` | The DOM resolves `@oxy.so/bloom-language/core` to `app-tokens.ts` (a table of values). | `app-tokens.ts`, `dom_runtime.rs`, `bloomc/src/dom.rs` |
| Tabs | `Tab(…).badge(…)` is still the table's tab, so its glyph is imported. | `bloomc/src/navigation.rs` |
| One screen, one chrome | A screen is one panel with one top toolbar and one bottom toolbar: of two toolbars declared in nested views one stays and the other, its box and its wrappers draw nothing (`data-toolbar`, `display: contents`); Back is given to the toolbar that is drawn (`navigationBack` in the environment), not looked for in the screen's root. See `screen-and-chrome.md`. | `nodes.css`, `top-toolbar.ts`, `navigator.ts`, `environment.ts` |
| Scroll | Document flow is the default for a screen the navigator draws: the document scrolls it, the card is a fixed frame (a fill and a veil with a hole) behind the content, the toolbar and the composer are sticky, the edge is the bar's own blur under a mask. A root that fills the height is bounded panels: each its own scroller, its mask on the box that holds it. The place of every scroller, the document's included, is kept by entry and written back on Back, Forward and reload (`scroll-restoration.ts`, `history.state`). See `screen-and-chrome.md`. | `nodes.css`, `navigator.ts`, `scroll-restoration.ts`, `list.ts`, `app-nodes.ts` |
| Route addresses | A route case has an address of its own with `@route("/@:handle")` (`claude/route-override`): drawn, found by it (a `%40` link too), push, back, forward and reload follow it. `harness/atroute-App.bloom` and `chrome-checks/gatroute.mjs` pin it. | `navigator.ts`, `route-pattern.ts`, `bloomc/src/navigation.rs` |

See `layout-audit.md` for everything that still measures and what replaces it, with the reads per interaction before and after (`gperf.mjs`).

## Chrome checks (`chrome-checks/`)

Playwright scripts (bun, `playwright-core`) against the served app on :4317, or a harness app: `gdeep` (deep links: `/@pepe`, `/@pepe/details`, `/@zzz` says "This gemie is not here", `/c/preview-alia`), `gaudit` (control sizes), `gtoolbar`, `gtitle`, `gcollapse`, `ghover`, `gcomposer`, `gdeck`, `gtyping`, `gtab`, `gdrsoft` (the real drawer's fades), `gv87` (56 buttons, the composer's circle), `gpage` (the gemie's page: four 56 circles with a 24 glyph, evenly spaced and centred, and the logo goes to `/`);
`gfill` (every route at three sizes, with the drawer open: one chrome, the composer's place), `gscroll` (document flow: `scrollY`, the fixed frame, sticky bars, the blur edge), `gpanels` (harness `Panels`: bounded panels, one split in two), `gcolumn` (harness `Column`), `grestore` (the page's place on back, forward and reload), `gab` (A/B numbers), `ginset`; harness apps `softedge-App.bloom` (`gsoft`), `mdedge-App.bloom` (`gmd4`), `harness/atroute-App.bloom` (`gatroute`).

## App patch (`gemies-web-check9.patch`, against v90 `9cd24dd9c`)

Web-only changes the app still needs (applied only in the scratch copy): the docked drawer's glyph calls `MenuState.shared.collapse()`; `MenuButton.web` draws the
menu button when docked and folded (read `MenuState` from a member: a direct read of the shared model is not observed); `App.bloom` passes `sidebarCollapsed`
and `collapsedSidebarWidth: 0` (Android's Bloom of `5dd3f153a` does not compile it); `ThreadActions.web` and a new `SidebarHover.web` use `.onHover` so a row's actions show
only on hover or focus.

## Known gaps, the app's

- **Cold load of the gemie's page** (`/agents/p1`, with `localStorage.setItem('bloom.kv:gemies.preferences:previewSession','true')`): the page says "The gemies could not be
  loaded". `GemieDetail`'s `load()` (`Catalog/CatalogScreens.bloom`, around line 516) looks only in `store.agents` and `store.mine`, which a link has not filled yet, and
  then calls `GemiesAPI().agent(id:)` even in the preview (the chat's `load()` guards that with `!PreviewState.shared.active`). Opened by a click it works, the stores being full.
  Fix there: with the preview active, `await loadCatalogue()` (or look in `previewAgents()` / `previewMine()`) before the lookup, and read again when `store.agents` changes.
- `CHAT_BUBBLE_MAX`-style caps and the "Preview" badge's placement were reported before (the badge is centred on the window, not the panel).
- The server of `bloom run web` answers 404 to an address whose end looks like an extension (`/@john.doe`).
