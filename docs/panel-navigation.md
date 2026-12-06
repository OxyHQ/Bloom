# Navigation by panel

Each panel of a window (a Deck, a split) has a navigator of its own: its own stack of screens, Back, Forward and history, independent of the others. It is implemented
once, in Bloom's core, for the DOM and for Android; an app only declares the panels. Apps with one stack change nothing: the page's stack is the same implicit navigator it
always was.

Code: `navigator.ts`, `navigation-history.ts`, `navigation-url.ts` and `scroll-restoration.ts` (DOM, `packages/bloom-language/src/dom/`); `Navigation.kt` (Android); the API in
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

- **Scroll.** A panel's places are its own (apart from the page's and the other panels'), by the panel's id and the entry's key: in memory, and in the session's storage under
  `bloom.scroll.<panel id>` so a remade panel comes back to them. A host that keeps the panel (a Deck's workspace, saved for each viewer and synced) owns the places instead: `NavigationPanel(scroll:, onScroll:)` hands it each place as it is written
  (a screen left, the page hidden) and restores from what it holds, so a reload, another device or another viewer's workspace comes back to them. A place a list cannot hold yet (the
  rows are still loading) is written again as the screen's tree changes, until it is held, the person takes the scroll or 8 s pass. On Android each stack holds its screens' saved state by entry.
- **Motion.** A screen fades in as the chat's entrances do (150 ms, ease-out, off under reduced motion); `data-direction` on `.bl-navigation-screens` says `forward`, `back`
  or `replace` (the first screen has none). On Android the stack's slide runs per stack.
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

- Exit transition of the screen that leaves (the new screen fades in; the old one is gone at once on the DOM). Android slides both.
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

Cada panel tiene su propio navegador: pila, atrás, adelante, `go(n)` e historial serializable (`NavigationHistory`). Se declara con `NavigationPanel` y `NavigationStack` dentro; los
enlaces y el atrás de cada pantalla van a su panel. La URL es solo la del panel activo, que recibe el atrás y adelante del navegador (en Android, el atrás del sistema). Una app de un
solo panel no cambia.
