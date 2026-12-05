---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A text with `.lines(n)` / `.lineLimit(n)` on the DOM ends in an ellipsis inside a column that aligns its children to the start (it was
  as wide as it was long and the sidebar cut it off); it is held to its column's width and may shrink in a flex row. A chip's label and a
  badge truncate the same way.
