---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.scrollPosition(id: $top)` on a `VirtualList` that does not page scrolls on the web (React) as
  on Kotlin: the row whose id is written scrolls to the top (animated, below the list's header),
  then the list writes `none` back, so writing the same id again scrolls again. An id no row has
  yet waits for the rows; `.refreshable` keeps it. Mention's profile scrolls its tabs row this way.
