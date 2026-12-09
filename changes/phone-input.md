---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `PhoneInput($number, title)` draws on the DOM and on Android, where it was B0960 and not covered: the number in Bloom's
  text field (the phone keyboard, the `tel` autofill) with the country-code select in its leading slot (the country's 3:2
  flag and `+dial`, an 8 corner, 6 by 4 in), the title with `.required()`'s asterisk and `.showsInfo()`'s glyph, and
  `.description()` under it, the error's when invalid. `.country($iso)` holds the chosen country (`US` by default) and
  `.countries([…])` narrows the list (the select's on the web, Bloom's sheet on Android: flag, name and calling code). The
  countries and flags are one table both platforms draw. A text field's `.trailingIcon` on Android is Bloom's glyph.
