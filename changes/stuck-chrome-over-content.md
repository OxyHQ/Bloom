---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-14: the stuck chrome always paints above the scrolling content'
---

- The stuck chrome (the top toolbar and the row a list pins under it, `.stickyIndices`) is drawn over every row that scrolls under it,
  whatever the row raises. Web: each list row is its own stacking context, so a row's `.overlay()` layer, a video, a transform or a
  glass stays at the row's level, under the pinned strip (rows of the first screenful whose overlay tied the strip's level were drawn
  over it). Android: the pinned row is above any level a row asks for (`.zIndex(n)`, a focused row), and the glass of rows passing
  under it, which the screen draws after its content, is cut where the pinned row is. Apps still use no z-index.
