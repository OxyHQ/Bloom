---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `HoverCard(trigger) { card }` on the DOM, converted from Bloom's web `HoverCard` (`hover-card.ts`): the card opens after the pointer rests on the
  trigger for `.openDelay` (400 ms) or keyboard focus (`:focus-visible`) reaches it, stays while the pointer is over the trigger or the card for
  `.closeDelay` (150 ms), and closes on Escape, a press outside or on the trigger, a scroll outside it, a resize, a route change and when the view goes
  away. One card is open at a time. It is placed once, as it opens, below the trigger (above when it does not fit, clamped 8px inside the viewport; a
  card above hangs from its bottom edge), out of flow, as a non-modal `dialog` on the menus' own panel: no layer over the page, no `inert`, no lock on
  the body, so the page keeps its scroll, clicks and focus in the document, a Deck panel and a compact shell. The card is built when it opens and
  disposed after its exit. Touch pointers and devices with no hover open nothing; Kotlin and Swift draw the trigger alone.
- `UserHoverCard(displayName, options)` on the DOM: the profile card (avatar, name and handle, bio, stat tiles, action, badge, footer, cover) with a
  skeleton in the card's own geometry while it loads.
- `ActivityHeatmap(days)` on the DOM, converted from Bloom's React heatmap: weeks as columns of seven rounded cells coloured by the thresholds a day's count
  meets (primary at four opacity steps by default), all dates in UTC and the grid ending on `.endDate` (or the latest day of its data), with `.days`,
  `.cellSize`, `.spacing`, `.weekStart`, `.levels`, `.colorScale`, `.emptyTint`, `.labels` and `.onPressDay`.
