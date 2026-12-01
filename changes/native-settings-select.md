---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: `SettingsSelect(label, $selection, items)` draws Bloom's settings select as React Native
  does on a phone (`Select`'s trigger and its sheet through `SheetShell`), at touch density:
  - the trigger: a pill of the field's rest border on Bloom's raised paint, at least 44dp tall,
    the chosen option's label in the size's medium type and the 16-unit chevron in the quiet ink;
    the compact field's 5dp block and 4dp gap, or the size's own with `.compact(false)`;
    `.disabled()` paints the quiet text and opens nothing;
  - pressed, Bloom's sheet titled with the label (`title-2-semibold`, 24 above, 16 in), each option
    a 44dp row with a 10dp corner, the chosen one highlighted and ticked at its end; choosing one
    closes the sheet, then sets the binding.
- `BloomSheet` takes a `header` (above the body's padding, SheetShell's `header`) and `onClosed`
  (called once the sheet has left).
