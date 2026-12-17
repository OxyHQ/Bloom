---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- A `JSONValue?` held in a local or a parameter, tested against `none` and then read with `?.` (`input != none && input?.object == none`), reads the standard
  library's property, `none` with the value, as `input.object` and `body["input"]?.object` do. The web emitted the TS field
  `.object`, always `undefined`; the Android emission is unchanged.
