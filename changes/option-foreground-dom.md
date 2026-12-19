---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- `Option(…).foreground(…)` on the DOM is the option's ink: its segment's label and glyph, its radio row's label (`segmented.ts`,
  `forms.ts`); `m$foreground` gives it to a node that takes it as its own. It coloured the option's template, which is never drawn.
