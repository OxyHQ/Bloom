---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The DOM renderer draws a plain `Text` as Bloom's `Text` with no variant draws it: 13px with the
  face's own line height, outside a row as inside one (it drew 15/20 outside a row). The bench's
  new `Settings/Texts` screen (a column, a wrapped line, nested runs, a row, its own size, leading
  and ink) goes from 94 parity differences to 0 against the React path.
