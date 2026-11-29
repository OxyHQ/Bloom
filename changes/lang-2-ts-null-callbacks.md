---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A Bloom callback whose result crosses into a TS `=> T | null` that does not allow `undefined` now returns `none` as `null` (an optional `x` as `x ?? null`). That covers a closure given for a TS parameter or a TS object type's field (`choose { key in names[key] }`), and a Bloom function value given there (`choose(named)` is wrapped). Where TS allows `undefined`, the result stays `undefined`. This finishes main's `T | null` interop ruling. **IR:** `FnTy.ret_null`, `ClosureInfo.null_ret`.
