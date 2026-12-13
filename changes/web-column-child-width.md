---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- On the web a column's child (a `VStack`'s, a `ZStack`'s, a `Card`'s) is never wider than the column, as on Android: under a start,
  centre or end alignment a child was as wide as its content, and a line that does not wrap (`.lines(1)`, a row holding one) pushed it
  past the column's edge (Mention's suggestion rows beside a video, on Watch and Clips). The line now ends in its ellipsis. A
  component's own `max-width` still wins; an action bar still bleeds past its column.
