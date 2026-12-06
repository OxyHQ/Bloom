---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- DOM: a screen's top toolbar docks with the row pinned under it (`VirtualList.stickyIndices`, `.sticky(.top)`), with no wiring from the app, and
  linked to the scroll as the original `ToolbarDockProvider` is. While the row is still in the flow the toolbar floats, transparent, with its edge
  effect; over the row's last 12px before it is held, the toolbar becomes the row's surface (the surface fill, no blur or fade left between the two) and
  the two read as one block whose foot is the row's own edge. The pinned row carries a mark (`bl-dock-mark`) that is the subject of a CSS view timeline
  measured against the row's own scroller, and the toolbar's fill (`::after`) and edge effect (`::before`) are animated by it over the same range: `p`
  and `1 - p` at every frame, in both directions, on the compositor (opacity only), with no transition. The timeline is scoped to the screen, so the
  panels of a Deck never share one. Where the browser has no scroll timelines (Firefox) one `IntersectionObserver` on the mark sets `data-docked` instead
  (it flips 24px before the row is held; the fill comes in at once and leaves over 150 ms, none under reduced motion). `.presentation(.bar)`,
  `.navigation` and `.content` toolbars are left as they are. A pinned list row is always laid out (`content-visibility: visible`). Android already did
  this from the list's state, per frame.
