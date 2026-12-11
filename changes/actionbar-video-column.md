---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A video's column of actions (`ActionBar { … }.axis(.vertical).size(.lg)`, Mention's Clips) is laid out at the original
  `EngagementBar`'s geometry again on the web and Android: a 28 glyph over its 13 count (the web's `lg` and `xl` rungs had
  been 24), each action at least the 44 target with 4 above and below and 6 each side (an action with no count a 44 square),
  the count on the face's own line. Making the action a compact Button (ADR 0015) had dropped the target and the padding, so
  the column shrank to its glyphs.
