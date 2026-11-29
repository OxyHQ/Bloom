---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's `catch Pattern` over an untyped `throws`: `catch ParseError.notANumber(let s)` matches
  that case of a thrown `ParseError`, binding its payload.
