---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's computed properties with `get` and `set`: `var full: String { get { … } set(value) { … } }`, where `set { … }` names the new value `newValue`. `x.full = v` calls the setter, lowered to `T$set$full`.
  - A class's setter sets its fields in place.
  - A value type's setter runs on a copy, which is written back to the place (`x = T$set$full(x, v)`, Swift's mutating setter), so the place must be a `var` (B0403).
  - `x.full += v` reads the getter first.
  - Assigning a computed property that has no `set` is B0403.
- **AST:** `TypeMemberKind::Computed.setter`, `Setter`. **CheckResult:** `AssignRes::Setter`.
