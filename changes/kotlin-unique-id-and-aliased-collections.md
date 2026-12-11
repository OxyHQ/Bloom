---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: `@State private var id = UniqueID()` compiles. Kotlin's `UniqueID` is a value class of its string with no other constructor, and the emitter wrote `UniqueID()`: the state is now `UniqueID(bloomUniqueId())`, the runtime's fresh identity (`b` and a counter, as the web's `$uniqueId()`), made once by the state's `remember`. Mention's feed rows (their thread hover) stopped every push's Android check.
- Kotlin: a `var` of an alias of a dictionary or an array that is written in place (`typealias Params = [String: String]`, then `var out: Params = [:]` and `out[key] = v`) is the alias's type in its mutable form (`MutableMap<String, String>`), as `[String: String]` written out already was. It was the alias, whose Kotlin `typealias` is the read-only `Map`, and kotlinc refused the write (Mention's `/compose` intent).
