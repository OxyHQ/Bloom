---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `public struct X: Screen` outside the app's routes is imported by another `.bloom` file (a
  migrated route that renders it): B0603 "has no `pub` item" before. Drawn there, it is mounted as
  the component it is (`Embed($jsx(X, { … }))`), as the screen's own file mounts it. A route's
  screen stays its default export, which no module imports by name.
