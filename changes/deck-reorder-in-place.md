---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A Deck's columns no longer flicker when they are reordered. The DOM runtime's keyed lists (`for … { }.id(…)`) move the fewest rows a new
  order needs, each in place where the browser can (`Node.moveBefore`): a moved row keeps its scroll, its focus, its playing media and its
  style, and nothing in it is drawn again. Before, the rows were taken out and put back, so every reordered Deck panel played its CSS entry
  (`@starting-style`) and narrowed to nothing and grew back on each drop; a panel now comes in from nothing only when it is new. A removed
  panel's closing picture stays in its own place instead of at the row's start.
- One reorder gesture for Bloom's lists, `reorder.ts` on the web and `Reorder.kt` on Android: the carried item follows the pointer, the
  others make way once, it lands in its slot and the new order is handed over once, on drop; a key commits at once and the moved items
  glide to their places. `DeckHandle` runs it on both platforms (Android's grip now carries the panel and the others make way), and
  `SortableChipRow`'s chips glide to their new places with it.
- `DeckState`'s new panel ids start past every id it started with or holds (`deck-4` after the defaults `deck-1` to `deck-3`), never `deck-0`.
