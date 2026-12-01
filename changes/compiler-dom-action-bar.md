---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws `ActionBar` and `Action` (were B0960) and their `.count`, `.countFormat`
  and `.showZeroCounts`; a `.controlSize()` above a bar sizes it, as on the React path. An
  `Action`'s options (its pop, count roll, busy spinner and active glyph) and a bar's `.axis` are
  B0960.
