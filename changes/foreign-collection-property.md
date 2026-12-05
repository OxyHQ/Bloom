---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `items.count`, `.isEmpty`, `.first` and `.last` of a TS value Bloom could not type (`Foreign`) are
  B0601 with the fix (annotate the value, or `items["count"]` for a TS field of that name). They
  compiled to the TS field of the same name, `undefined` for an array, so `items.count > 0` was
  always false and the list never drew (Mention's G6). `if let v = <TS ternary>` already tests the
  value for `null` (#1593); a regression test now holds Mention's G4 shape.
