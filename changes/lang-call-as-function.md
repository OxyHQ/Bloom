---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's `callAsFunction`: a value whose type declares it is called as a function (`add(2)` is
  `Adder$callAsFunction(add, 2)`), its overloads chosen by the call's labels, `async` and
  `throws` included.
