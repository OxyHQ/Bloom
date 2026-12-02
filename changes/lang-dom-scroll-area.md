---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM renderer draws `ScrollArea`: Bloom's scroll area as react-native-web's scroll view in its
  frame, vertical or `.axis(.horizontal)`, its content taking `.spacing()` and `.contentMargins()`,
  the browser's bar hidden. Bloom's own bar (drawn over the content while it scrolls) is not drawn
  yet: a chain without `.scrollbar(.never)` warns instead of dropping it silently.
