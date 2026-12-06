---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `NavigationPanel(scroll:, onScroll:)`: a host that keeps a panel (a Deck's workspace) owns where each of its screens was scrolled to, by entry key. The DOM tells it each place as it is written (a screen left, the page hidden or put away) and restores from what it holds, so a reload, another device or another viewer's workspace comes back to them; a place a list cannot hold yet (rows still loading) is written again as the screen's tree changes, until it is held, the person takes the scroll or 8 s pass. Android's runtime takes and ignores them (its stacks keep each screen's saved state by entry).
- `ColorPresets.bloom`: `colorPresets()`, `handleColorPresets()`, `premiumColorPresets()` (the theme's own lists, in the registry's order) and `namedColorPreset(_:)` (a persisted name as the token `.colorPreset` takes), for an app that lets a person choose a colour; the DOM reads the paint engine's registry, the React build `@oxy.so/bloom/theme`, Android `BloomPresets` (which now lists `handleNames` and `premiumNames`).
- `.colorPreset(none)` is allowed: the view is drawn in the colour around it, as `.colorScope(none)` already was.
- BloomUI's `Deck` keeps a panel's `colorPreset`, `options` (the app's own switches, `DeckState.setOption`) and each screen's places in its snapshot and `apply`; `Deck(colors:)` gives the panel settings a Base color row and draws the panel in its colour (a screen's own colour is laid over it), `Deck(more:)` adds groups of the app's rows after the first; the first group is one `GroupedSection` of titled rows as the original's.
