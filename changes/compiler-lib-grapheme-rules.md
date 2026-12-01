---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- `bloomc build --lib` compiles the language's grapheme rules (`grapheme-rules`, `uax29`) beside
  its string helpers, as the language now keeps them in modules of their own.
