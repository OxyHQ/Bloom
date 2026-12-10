---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- The `Bloom` package a manifest depends on (`"Bloom": "3.0.0"`, `.package("Bloom", from: "3.0.0")`) is the released
  language, `@oxy.so/bloom-language`, not the React kit `@oxy.so/bloom` this repository no longer releases: `bloom new`
  writes `"Bloom": "3.0.0"`, and `bloom add Bloom` resolves the language's version. A manifest that still says `24.5.0`
  builds as before (nothing installs it); write the language's version to match.
