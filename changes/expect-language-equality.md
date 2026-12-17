---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- `#expect(a == b)` in `bloom test` holds `none` as the language does: a struct built without a defaulted optional field now equals
  one built with `none` there, and a decoded `null` equals `none` (the test runtime's deep equal told an absent key, `undefined` and
  `null` apart). A failure still shows both values.
