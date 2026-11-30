---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `Binding(get:set:)` setter's untyped parameter takes the getter's type, or the type of the
  binding the call is passed as, the way Swift infers it: `Binding(get: "\(days)", set: { value
  in value.trimmed() … })` no longer reports B0209 (`_` has no method `trimmed`). A getter that
  needs a type to be read (`none`, `.anyone`, a literal such as `"anyone"`) still takes it from
  the setter (lang-mention-25's repro).
