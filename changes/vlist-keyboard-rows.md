---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.keyboardNavigation(.rows)` on a `VirtualList`: its rows are one roving focus group. On the DOM `j` and `k` move the focus to
  the next and the previous row from anywhere in the page (not while typing, with a key held or behind a modal), `↓` and `↑` from
  a row, and `Enter` opens the row; only the row holding the group's place is a tab stop, and a row the window gave back is drawn
  and brought into view under the chrome before it is focused, its content kept while it holds the focus. On Android the same keys
  and the D-pad step row by row, each row one stop, a row the lazy list has not composed scrolled to first.
