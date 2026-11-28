---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A `[String: V]` (a JS object) can now be given to a generic `[K: V]` (`<K: Hashable>`, a `Map`), as Swift allows. It crosses as a copy in the other representation (`new Map(Object.entries(x))`). A `[K: V]` result whose `K` is `String` crosses back to a `[String: V]` as `Object.fromEntries(x)`. Optionals are bridged too, and so is an `inout` argument, which is written back as an object. Before, this was B0201. **CheckResult:** `dict_bridges` (`DictBridge::ToDict`/`ToRecord`).
