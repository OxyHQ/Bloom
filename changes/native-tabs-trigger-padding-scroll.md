---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a tab has Bloom's trigger padding (Tabs.tsx's `GEOMETRY`: underline 10 across and 8
  down, pill and filled 8 and 5; label to count 10 and 4), so a strip's tabs no longer run
  together. A strip wider than its room scrolls sideways instead of cutting its last tabs, and
  brings the chosen tab into view, centred where it can be. `fullWidth` still shares the width.
  A strip whose parent gives it unbounded width (a row that measures its children unbounded, as
  Profile's grid frame does) takes its tabs' own width instead of crashing Compose's scroll.
