---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- A range is no longer an `[Int]`: where an array is expected (`total(0..<n)`, `let xs: [Int] =
  0..<n`), it is B0201, and the fix-it writes `Array(0..<n)`. `a..<b` where a `ClosedRange` is
  expected is B0201 too. Sequence members (`(0..<n).map`, `.filter`, `.enumerated()`) and `for`
  are unchanged.
