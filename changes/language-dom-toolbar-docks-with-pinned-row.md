---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- DOM: a screen's top toolbar docks with the row pinned under it (`VirtualList.stickyIndices`, `.sticky(.top)`), with no wiring from
  the app. While the row is still in the flow the toolbar floats, transparent, with its edge effect; once the row is within 12px of
  being held under it, the toolbar becomes the row's surface (the surface fill, no blur or fade left between the two) and the two read
  as one block whose foot is the row's own edge. The change is a 150 ms ease-out (none under reduced motion). The state is one
  `IntersectionObserver` on a mark the pinned row carries (`data-docked` on the row, the toolbar reads it with `:has`): nothing is
  measured and no scroll position is read, and it works in every engine (`@container scroll-state(stuck)` is Chrome's alone, scroll
  timelines are not in Firefox). `.presentation(.bar)`, `.navigation` and `.content` toolbars are left as they are. A pinned list row
  is also always laid out (`content-visibility: visible`), so it never clips its mark. Android already did this from the list's
  state (`ScreenScroll.docked`).
