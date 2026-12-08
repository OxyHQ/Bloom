---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `RawLocalStorage` (Storage): `string(_:)`, `set(_:for:)` and `remove(_:)` on the web's `localStorage` under the exact key, with none of the stores' `bloom.<kind>:<name>:` namespace, so a Bloom page shares a key with other code of its origin (a React app's `oxy.auth.v1`). A refused write stays in memory; Android and iOS keep the keys in the key-value store `bloom.raw`. The other stores are unchanged.
