---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- **On Kotlin, an enum case named like a type no longer breaks the enum.** A payload enum's cases
  are classes nested in its `sealed interface`, so a case named `list`, `map`, `string` or `pair`
  hid Kotlin's own type of that name inside the enum. A `List<String>` in its members stopped
  compiling, and `case string(s: String)` typed its own field as the case. A case named like one of
  Kotlin's default imports, or one of the runtime's field types, now becomes a class with a `_`
  (`Route.List_`). The case names in its Codable JSON are unchanged.
