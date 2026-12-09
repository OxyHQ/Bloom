---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- A `Chip`'s sizes are the kit's `CHIP_GEOMETRY` on the DOM and on Android: `md`, the default, is 24 tall with 6 at its sides (it was 32 with 12); `xs` 20, `sm` 24 at 12/16, `lg` 28, `xl` 32 with 12 and an 8 gap, `2xl` 44, at least 48 wide. A glyph in the chip takes the rung's box (13, 14, 16, 18) and the remove button sits in it with a 16 cross. Only an outlined or an inverted chip draws a stroke, and `inverted` is the kit's: a hairline on the page at rest, the page's reading pair turned over once on. A row that drew the old 32 asks for `.size(.xl)`.
