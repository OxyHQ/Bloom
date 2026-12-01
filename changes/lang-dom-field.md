---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime's `Field(label, …control)`, Bloom's field without React: its label (with
  `.required()`'s asterisk), the control, and `.description` or the `.error` (an alert) under it,
  in the text field palette's colours per surface depth. A `TextField`, `SecureField` or `Search`
  inside takes the field's label as its name, its id and `aria-describedby`, and its error,
  `.disabled()` and `.required()`; `.multiple()` makes it a group. Its stylesheet is kept only on a
  page that draws one.
