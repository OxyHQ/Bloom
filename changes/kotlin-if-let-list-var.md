---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android (Kotlin): a `var` that starts as an `if let` binding in a condition list (`if let v = x, !v.isEmpty { var name = v }`)
  or in an `if let` used as a value takes the binding's type, as one in an `if let` alone already did; Kotlin read the binding's
  declared nullable type and refused it, while `bloom check` passed (Inbox's search folder chip).
