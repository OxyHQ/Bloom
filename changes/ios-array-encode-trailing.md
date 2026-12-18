---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
opt-in: "`Array.encode(items) { item in … }` (a trailing-closure codec) on iOS"
---

- iOS: `Array.encode(items) { item in … }` writes the array's type out (`[Item].encode(items, { … })`) as `Array.encode(items, codec)`
  already did: Swift cannot infer `Element` from `Array` alone, so the trailing-closure form did not compile.
