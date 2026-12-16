---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- On the web (and in Bloom IR), `catch let e as T` of a struct or class catches only a `T`, as Swift's does and as Android
  and iOS already did: a struct is tested by its fields, a Bloom or TS class with `instanceof`, and any other error goes on
  to the next catch, or out of the `do`. It caught every error as a `T`, and skipped the catches after it (Allo's
  `catch let failure as MlsEngineError` then `as AlloStepError`, Gemies' `as TranscriptionFailure`).
