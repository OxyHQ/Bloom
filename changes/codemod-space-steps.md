---
package: '@oxy.so/bloom-language-codemod'
bump: minor
section: Added
---

- A margin, padding or gap step that the className table has no row for (no app writes it as a
  class) is converted when its points are a space token, the way a frame length already was.
  A style's `margin: 24` is now `.margin('all', '2xl')` (`m-6`), and `gap-x-1.5` is
  `.horizontalSpacing('6')`. A step that matches no token stays JSX.
