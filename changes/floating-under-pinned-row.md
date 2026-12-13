---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `VirtualList(…).floatingContent(view)` hangs from the foot of the row the list pins (`.stickyIndices`, a profile's tab strip) wherever
  that row is, never over it: Mention's "N new posts" pill covered a profile's tabs while the strip sat under the summary. The web
  places it with CSS anchor positioning (the first pinned row is the list's anchor; the script that measured the pinned rows is gone),
  Android and iOS from the list's own layout, one rule on the three (`floatingLineTop`, `bloomFloatingLineTop`).
