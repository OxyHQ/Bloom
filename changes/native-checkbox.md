---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: `Checkbox($isOn, label)` draws Bloom's checkbox as React Native does: the box (16dp at
  `md`; 12, 14, 20 at the other sizes) centred on the label's first line, 8dp from it, the label in
  the size's medium type and a `.description` 2dp under it in the quiet ink. Unmarked, the box is
  the card on Bloom's material in a 1px border; marked, the tint's ramp (500 to 600, lighter while
  pressed) with its inner highlight and the tick drawn in over 200ms; `.indeterminate()` draws a
  bar. A press on the row toggles it; `.disabled()` dims the box alone and `.readOnly()` takes no
  press. `.size` and `.tint` choose the rung and the ramp's colour.
