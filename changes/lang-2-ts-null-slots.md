---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `none` crossing into a TS slot typed `T | null` that does not allow `undefined` is now `null`, since the TS side may test `=== null`. That covers a TS function's argument (`open(none)` is `open(null)`, an optional `x` is `x ?? null`) and a TS object type's field (`{ media: null }`). Where TS allows `undefined` (`?:`, `| undefined`, `| void`), `none` stays `undefined`, or the optional field is left out. Main's interop ruling, repro from lang-mention-18. **IR:** `ParamTy.null`, `FieldDef.null`.
