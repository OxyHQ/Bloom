---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloomc migrate`: a type parameter bounded by `string` (`<Code extends string>`, a picker over a
  string union) is no parameter in Bloom, `Code` read as `String`. It was printed as `struct X<Code>`,
  which failed on a `String` operation of it (`foldSearchText(option.code)`, `===`).
