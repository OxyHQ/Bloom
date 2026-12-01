---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime's `.offset(x:, y:)` (a space token or points, moved from where it is laid out,
  as the React path's transform; a getter moves it), a ZStack's `.alignment` (where each child
  sits, as Bloom's `DepthStack`), and `.textAlign` (`start` and `end` written left and right, as the
  React path does). A ZStack now centres its children by default and paints a later child over an
  earlier one, as Bloom's does.
