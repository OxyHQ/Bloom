---
package: '@oxy.so/bloom'
bump: minor
section: Added
---

- `VirtualListHandle.scrollToIndex({ index, animated })` scrolls an item of `data` to the top of
  the list, below the header that overlaps it (where a sticky row pins), animated unless
  `animated: false`. Native uses FlashList's own (`FlatList` without it, reaching a row it has not
  laid out in a few tries); the web scrolls the Screen's scroller through the window virtualizer,
  which lands on the row as the rows it passes measure, and scrolls a grid to the item's row.
