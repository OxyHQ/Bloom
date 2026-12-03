---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a child that grows in a stack (`.grow()`, `.flex("1")`) now ends where its share of the
  room ends, as Yoga's flex-grow box does. Before this, the stack placed the children after it from
  the end of the grower's content, so a row's trailing chevron sat right after the text instead of
  at the row's end (99 px too far left in Mention's Who to follow invite banner on the Pixel 8a),
  and a column's footer sat under its growing body's content.
