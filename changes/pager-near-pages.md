---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Pager($page, count) { index in … }` (Compose's `HorizontalPager(pageCount) { page -> … }`): a page for each index below `count`, of
  which the closure draws only the one in front and the one on each side of it (the page a turn shows is ready); every page is the
  pager's own box, which holds a far page's room with nothing in it, so a story viewer of fifty people draws three and writes no empty
  page of its own. The closure takes the index and draws a view or nothing (`View?`). The DOM's `PagerPages` builds each page under its
  own root as it comes near and lets it go when far (`pager.ts`), Compose's `Pager(selection, count) { index -> … }` composes only the
  near ones, SwiftUI's `Pager($page, count) { index in … }` a `ForEach` of boxes. The children form (`Pager($page) { … }`) is unchanged.
