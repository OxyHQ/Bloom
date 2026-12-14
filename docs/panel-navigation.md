# Navigation by panel

Each panel of a window (a Deck, a split) has a navigator of its own: its own stack of screens, Back, Forward and history, independent of the others. It is implemented
once, in Bloom's core, for the DOM and for Android; an app only declares the panels. Apps with one stack change nothing: the page's stack is the same implicit navigator it
always was.

Code: `navigator.ts`, `navigation-history.ts`, `navigation-url.ts` and `scroll-restoration.ts` (DOM, `runtime/web/src/`); `Navigation.kt` (Android); the API in
`stdlib/Bloom/Navigation.bloom`. Checks: `__tests__/panel-navigation.test.ts` (jsdom), `scripts/panel-navigation-web.mjs` (Chromium), `scripts/panel-navigation-device.mjs`
(emulator), `tests/golden/panel_navigation.kt`, `tests/kotlin_panel_navigation.rs`.

## The model

- **A history** is a tape of entries and the place on it: `NavigationHistory(entries: [HistoryEntry], index: Int)`. An entry is `HistoryEntry(key, path)`: `key` is unique in
  the history and never empty (a screen's scroll place and saved state are kept by it), `path` is the address the app's routes name (`/post/42`, `/@pepe`). It is plain data:
  save it as JSON, hand it back, and the same screens are drawn. The screen in front is `entries[index]`; Back moves `index` down, Forward up, a push throws away what is ahead.
- **A navigator** is one `NavigationStack`'s history and what draws it. A stack drawn inside a `NavigationPanel` is a panel's navigator. A stack drawn inside another stack's
  screens is a nested navigator (its own history, never the address bar). Any other stack is the page's: the browser's history and address bar follow it.
- **Who a call belongs to.** `NavigationLink`, the Back of a screen's toolbar and `NavigationStack` itself belong to the stack they are drawn in, exactly (read from the
  environment, no matter which panel the person touched last). A bare `push(route)`, `replace`, `dismiss()`, `goForward()`, `go(_:)` of a handler belongs to the panel the
  person last touched or typed in, else the active panel, else the page's stack.

## Screens kept under the one in front

Every navigator is a native stack (Expo Router's, React Navigation's, SwiftUI's `NavigationStack`): going back returns to the screen under the one in front exactly as it
was left, instantly.

- **What is kept.** The screens of the stack up to the one in front: each is drawn once, in a box of its own (`.bl-navigation-screen`, `display: contents`, a
  `.bl-navigation-screens` too so the stack's rules hold for it), as its own reactive root. A covered screen is `hidden`, `display: none` and `inert` (out of the layout, the
  accessibility tree and the focus order), its videos and sounds are paused, and it claims nothing of the page around it (`data-bl-covered`: a screen's colour, a page flag such
  as the deck's snap). Its views, `@State`, models and what it read stay; its `.task`s do not run again; its observers see it off screen (a video that plays by itself waits, a
  list's end reads nothing more). With a tab bar, each tab's page is kept once shown, as a tab navigator keeps its tabs. On Android the stack keeps covered screens composed
  and each tab page composed (`Navigation.kt`, `SaveableStateHolder` per entry).
- **Video in the media dock.** On the web, a player held by `VideoPlayer.keepAlive(true)` is exempt from the covered screen's pause, even when a shared element has
  no matching destination. The dock and the page take turns displaying the same video element at its current position. A pause requested during that transfer still
  takes effect. While the dock plays with sound, a feed's autoplay stays silent, including when a visible row switches to another video.
- **What goes.** A screen that leaves the stack goes with everything it drew: Back takes the front one away, a replace does not keep the screen it replaces, a reset (a tab
  chosen) starts its tab alone. Forward to a screen Back took away draws it again (a native stack keeps no popped screen). The browser's Back and Forward (`popstate`) are the
  same moves.
- **Back.** The screen shown again is the same nodes; it is put where it was scrolled to (each scroller's place, by its entry, read when it was left) synchronously, before
  the page is painted, so nothing jumps; the focus goes back to what had it (the link that opened the screen that left); no fade plays (the fade is a new screen's arrival).
  `.onScreenFocus` runs again (it ran its blur when the screen was covered). A restoration still waiting for a screen's content ends when a newer one starts or the screen is left.
- **The primitive: `keepAlive` (`navigator.ts`).** One retention for everything that keeps a child alive while another is shown: `keepAlive(parent, className, made,
  build, inside?)` draws `build` once in a box of its own appended to `parent` (`display: contents`), as its own reactive root under `made` (the `context()` the keeper was
  built in), and returns a `Kept`: `cover()` (out of the layout, the accessibility tree and the focus order, media paused, `data-bl-covered` so it claims nothing of the page),
  `uncover()` (in sight as it was), `dispose()` (ends it and removes its box), `active` (what `.onScreenFocus` in it reads: `inside` and not covered), `focus` (what had the
  focus when it was covered). While it is covered, a node another child of `parent` takes (a view built once outside both and handed to each, a profile's summary) is noted
  with a `MutationObserver` and put back where it was on `uncover()`. The stack keeps each screen with it; a tabs screen's `TabContent` keeps each tab's page with it (the
  caller decides what to keep and when to let go). On Android, `TabContent` keeps each tab composed (`Navigation.kt`).
- **Another address of the same route.** A screen's route values are reactive inputs, so a screen can stay while its address changes:
  - **A replace with the case in front** (Clips following the reel in front: `/clips/A` to `/clips/B`) is the same entry at its new address: the same screen,
    its values changed in place (no new screen, no fade, no scroll jump, nothing drawn again), and no history step (Back leaves the screen). For any case.
  - **A push of another address of a `@reuse` case** (`@reuse` above the case, `@reuse struct WatchScreen: View` in file routes: Watch's next video, a
    suggestion) is a new entry, so Back has somewhere to go, drawn by the same screen: its values change in place, its player stays (in full screen too).
    Back and Forward between those entries change them again (each entry keeps its scroll place; a new one starts at the top). The stack's model stays one
    screen per run of entries, as a `@tab` run is (`screensOf`): a screen pushed over the run is its own, and Back to the run shows the same screen.
  - **A push of another address of any other case** (`/p/1` to `/p/2`) is a native stack's: a new screen over the one before, which is kept (Back returns to
    it as it was left).
  - **How the values reach the screen.** The DOM hands each kept screen a live route (`liveRoute`, `navigator.ts`): one value for the screen's life whose
    values read the entry it shows now; the arm of a `switch` on a reactive value reads what its pattern binds through it while the arm holds (the compiler's
    `dom_held_arm`), so `RouteScreen`'s `case let .watch(id)` gives `WatchScreen` a getter of `id`, and the arm is drawn again only when the case changes. On
    Android the entry's route is state (`RouteEntry.route`): a replace with the same case, or a push of a `@reuse` case (`Routable.routeReuses`), sets it, and
    Compose passes the new values to the same composables. A screen loads by its values where it reads them (`.task(id: id)`), never once at its start.
  - Nothing outside the stack is built again: the shell, the sidebar and the rails are views around the stack, and a push changes only the stack's screens. What an app draws around the stack from the address (`@Environment(\.pathname)`) must be a
  branch on the kind of page (an `if` in a view's body, which Bloom draws again only when the branch changes), not an expression read where it is drawn (a view
  argument such as `context: onWatch() ? Rail() : none`, which is built again at every address). A screen that publishes something to the views around it does it
  in `.onScreenFocus` (and takes it back in `.onScreenBlur`), not in `.onAppear`, since a kept screen comes in front again without appearing again.
- **Data.** A kept screen reads nothing again, so an app's `.task(id:)` loads and its stores need no cache to survive Back. `@Query` and `@PagedQuery` (Bloom Data's
  `QueryCache`) show a cached value at once and read again quietly only when it is stale, for a screen that is drawn again.

Checks: `__tests__/stack-retention.test.ts` (node identity, no task run again, focus, a replace, media paused, page flags, tab bar pages, `keepAlive` giving back a
shared node), `__tests__/same-route.test.ts` (a replace and a `@reuse` push keep the screen node and change its values, Back gives them back),
`__tests__/tab-routes.test.ts`, `__tests__/scroll-restoration.test.ts`; `tests/dom_route_params.rs` (the arm's getters), `tests/kotlin_route_reuse.rs`.

## The API (`.bloom`)

```swift
NavigationPanel(
  id: panel.id,                                     // unique in the window, the same each time the panel is made again
  active: { deck.active == panel.id },              // a closure: read where the panel draws, so a change never remakes the panel
  source: panel.source,                             // the path it starts from when it has no history
  state: { panel.history },                         // optional: a history the host owns (controlled); `none` starts from `source`
  onChange: { h in panel.history = h },             // every push, replace, back, forward, go: what to save
  openPanel: { path in deck.add(path) }             // opens a path in a new panel
) {
  NavigationStack(root: Route.feed) { route in screen(route) }
}

NavigationLink(Route.post(id: "1")) { Row() }                    // pushes in the panel it is drawn in
NavigationLink(Route.post(id: "1"), newPanel: true) { Row() }    // opens in a new panel (here, when the host has none)
Button("Beside") { openInNewPanel(Route.post(id: "1")) }         // false when the host has none
Button("Back") { dismiss() }    Button("Forward") { goForward() }    Button("Back 2") { go(-2) }
canDismiss()    canGoForward()    navigationHistory()                // the history as data
```

Controlled or not: with `state`, the stack draws what the closure returns and `onChange` asks to change it, so the host stores what it is given and the stack draws it back.
Without `state` the panel keeps its own history and `onChange` still tells the host (to save it). A ⌘/Ctrl-click on a link (DOM) opens a new panel when the host gave
`openPanel`; without it, it is the browser's (a new tab). Shift, Alt and a middle click are always the browser's.

## The address bar (DOM)

One navigator owns the URL: the active panel (`active`), else the page's stack. It writes its screen's address (`pushState` on a push, `replaceState` on a replace or when it
becomes the active one, no new entry); the others never read or write it. The browser's Back and Forward reach the owner: it takes the snapshot the browser entry holds when that
entry is its own; when the entry is another panel's it moves as many screens as the browser did (the active panel goes back one screen). The page's own stack goes through the
browser's `history.go`, so it is the browser's tape. Each browser entry holds `{ seq, owner, tape }` under `history.state.bloomNav`; a reload reads it back. On Android there is
no address bar: the system's Back goes to the active panel's stack (the page's, when no panel is active).

## Scroll, motion, accessibility

- **Scroll.** Back and Forward put every scroller of a screen where the person left it. A stack draws the screen of its front entry and draws it again when the entry comes back,
  so what a screen scrolled to is kept by the entry (`scroll-restoration.ts`): read once when the screen is left, written when it is drawn again. A screen's scrollers are one list: the
  document first (single column), then each box that scrolls by itself, in order; a place is `[row, offset]`, where a `VirtualList` is the row at its top and how far that row's top is from the
  edge (its rows far from the top are only estimated until seen, so a pixel offset would land on another row) and any other scroller is `[-1, top]`. A screen with no place starts at the top.
  A place a scroller cannot hold yet (a feed that is still arriving, an image that has not loaded) is written again, one frame after the tree or the content's size changes (nothing is
  polled), until it is held, the person takes the scroll, or 8 s pass; a list stays on its row until the layout has been still for 250 ms, because the rows around it are laid out as they come
  into sight. It is always an instant write: `scroll-behavior` and reduced motion never make a restoration a scroll the person watches. The page's stack takes the document over from the browser
  (`history.scrollRestoration = 'manual'`: the browser restores for the entry it reaches, while the screen that is leaving is still drawn, and once), and keeps its places in memory and in
  `history.state` so a reload comes back; what is left of the document is how far a Deck wider than the window is scrolled across, which a reload brings back from the session's storage. A panel's
  places are its own (apart from the page's and the other panels'), by the panel's id and the entry's key: in memory (the last 32 panels), and in the session's storage under
  `bloom.scroll.<panel id>` so a remade panel comes back to them. The places of an entry the history dropped (a push drops what was ahead) go with it. A host that keeps the panel (a Deck's workspace,
  saved for each viewer and synced) owns the places instead: `NavigationPanel(scroll:, onScroll:)` hands it each place as it is written (a screen left, the page hidden, an entry dropped) and
  restores from what it holds, so a reload, another device or another viewer's workspace comes back to them. On Android each stack holds its screens' saved state by entry.
- **Motion.** A screen fades in as the chat's entrances do (150 ms, ease-out, off under reduced motion); `data-direction` on `.bl-navigation-screens` says `forward`, `back`
  or `replace` (the first screen has none). On Android the stack's slide runs per stack. A navigation can choose another transition for itself:
  `push(route, transition: .sweep(from: .top))` turns the screen behind a band of colour on the web (`docs/sweep-transition.md`); Android and iOS play their own.
- **Accessibility.** The stack has a polite live region that says the new screen's title; the focus goes to the screen that came in when the person was in that stack (or in
  no control: the link they pressed is gone), never taking it from a field in another panel; a link to the screen in front is `aria-current="page"` (Android: "Current
  page"); each stack is one traversal group on Android.

## Equivalence with the old kit (`src/app-shell`, `src/panel-routing`)

| Old kit | Bloom |
| --- | --- |
| `PanelNavigationController.entries`, `index`, `entry` | `NavigationHistory.entries`, `.index`; the front entry is `entries[index]` |
| `canGoBack`, `canGoForward` | `canDismiss()`, `canGoForward()` |
| `push`, `replace` | `push(route)`, `replace(route)` (a route, not `{ name, params }`: its address is the entry's `path`) |
| `go(delta)`, `back()`, `forward()` | `go(delta)`, `dismiss()`, `goForward()` |
| keys unique and nonempty, `normalizePanelHistory` (empty is the root) | the same: a history with a repeated or empty key is refused; an empty one is the `source` or the root |
| `PanelNavigationOptions.initialEntries` | `source:` (one path) or `state:` returning a history |
| `state` + `onNavigationChange` (controlled) | `state:` + `onChange:` |
| `scrollRestoration` isolated by panel, content id `panelId:entryKey` | per-panel places by panel id and entry key (storage `bloom.scroll.<id>`) |
| browser URL integration is the host's | the core does it: the active panel owns the URL (above) |
| `PanelRouter`: `dismiss(n)`, `dismissAll`, `dismissTo`, `setParams`, `prefetch`, `navigate` | `go(-n)` covers `dismiss(n)` and `dismissAll`; the rest pending |
| `Link` leaves modified clicks to the browser | the same, but ⌘/Ctrl-click opens a new panel when the host has `openPanel` |
| `useFocusEffect` per panel (active only) | pending (a screen's focus effect does not read the panel's `active` yet) |
| `Redirect` replaces in the panel | `replace(route)` in the panel; the `Redirect` view is the router's, pending for the DOM |

## Pending

- Exit transition of the screen that leaves (a new screen fades in; the old one is covered at once on the DOM, and a kept screen shown again does not fade). Android slides both.
- `dismissTo`, `setParams`, `Redirect` and a per-panel `useFocusEffect` on the DOM. SwiftUI (not started, as `NavigationLink`).
- Android: no live announcement of the new screen's title; a modified click does not exist there.
- `@Environment(\.pathname)` (on `claude/mention-gaps`) reads the page's path; with panels it should read the owner's: `setPathname(owner.path())` where the owner moves.

## Adoption for a Deck

The Deck's `claude/dom-gaps-mention` prototype (`a56cd3dd3`: the `deckPanel` environment value, `PanelHistory`, `lastInteraction`/`panelStacks` in `navigator.ts`) is replaced by
this. To migrate: in `Deck`, wrap `screen(panel)` in `NavigationPanel(id: panel.id, active: { state.active == panel.id }, source: panel.source, state: { panel.history },
onChange: { h in state.navigate(panel.id, h) }, openPanel: { path in state.add(path) })`; make `DeckPanelState.entries: [String]` a `history: NavigationHistory?` (the saved record keeps
it as JSON: keys and paths, `normalizeNavigation` rules map one to one); delete `deckPanelHistory`, `DeckPanelHistory`, `PanelHistory` and the interaction tracking from
`navigator.ts`; `reset(id)` sets `history = none`. The main panel (`AppShell.main`) stays a plain `NavigationStack`: the page's stack, which owns the URL only while no panel is active.

## Resumen

Cada panel tiene su propio navegador: pila, atrás, adelante, `go(n)` e historial serializable (`NavigationHistory`). Es una pila nativa: las pantallas de debajo se conservan
tapadas (los mismos nodos, sin volver a leer ni a ejecutar `.task`), y atrás las muestra tal cual, en su sitio de scroll, antes de pintar; cada pestaña de la barra también se
conserva. La primitiva común es `keepAlive` (pantallas de la pila y páginas de `TabContent`). Los valores de la ruta llegan a la pantalla como lecturas reactivas: un `replace` a la misma ruta cambia los valores de la misma pantalla sin rehacer nada,
y un `push` de otra dirección de una ruta `@reuse` añade una entrada (Atrás devuelve la anterior) dibujada por la misma pantalla. Se declara con `NavigationPanel` y `NavigationStack` dentro; los
enlaces y el atrás de cada pantalla van a su panel. La URL es solo la del panel activo, que recibe el atrás y adelante del navegador (en Android, el atrás del sistema). Una app de un
solo panel no cambia.
