---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- `AppShell(deck:)` is a builder (`deck: { Deck(...) }`) and draws `main` (and `footer`) as the Deck's FIRST panel, from `lg` (`Viewport.shared.wide`): the app's page stack is
  mounted once, owns the address bar and the browser's Back and Forward, and every press outside a panel (the sidebar) reaches it; the Deck's columns keep their own histories apart
  (`NavigationPanel(active: false)`). Below `lg` no Deck is made. A shell with a Deck needs no `scroll: .bounded` or `style:`. `DeckPanelState` loses `flexible` and `controls`
  (the fixed main panel is the shell's: `panelGrow(false)`), `DeckState` gains `leading`, `use(key)`, and `@Environment(\.deckHosted)` says a view is in a Deck panel.
- `Viewport.shared.wide`: the window is 1024 CSS pixels (the web's `lg`) or wider, observed like `regular`.
- A Deck row's panels are drawn at their width from the first frame: the grow-from-nothing entrance is for panels added to a row that is ready (`data-deck-ready`).
