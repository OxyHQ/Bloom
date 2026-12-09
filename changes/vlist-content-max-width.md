---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- A `VirtualList`'s rows are as wide as the list (the column the screen gives it) on the DOM, as on Android: the 664 px cap the
  stylesheet put on every row is gone, so a grid of media spans a wide page. `.contentMaxWidth(n)` is a list's own reading column,
  every row at most `n` and centred, on the DOM and Android (a chat's: `.contentMaxWidth(664)`).
