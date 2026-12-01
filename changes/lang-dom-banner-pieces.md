---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM renderer draws a `Button`'s `.inverted()` (Bloom's `inverted`: its fill the page's
  text colour, its label the page's background, in each style's palette) and
  `.safeAreaPadding(edge)` (the device's inset on each side it names, added to the view's own top
  and bottom padding, as `SafeAreaPadded` pads). A `.style(.plain)` button is no longer drawn
  with the material under it: it is flat, as Bloom's plain button is, and its hover fill is its
  palette's.
