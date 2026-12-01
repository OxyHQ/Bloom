---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The DOM renderer draws a font of Bloom's type ramp (`.font(.headline)`, `.font(.title2)`,
  `.font(.caption1)`…) as Bloom's `Text` draws its `variant`: the family's size, line height and
  tracking, and the display face for the big titles (`title-*`, `display-*`, `large-title`). It
  was silently dropped. The line height is the step at the text's weight wherever the weight is
  set (on the text, or on a stack above or below the font), and a leading of the chain's own
  still wins. `.font(.mono)`, `.font(.display)` and `.font(.systemMono)` now set their face too;
  they were dropped as well.
