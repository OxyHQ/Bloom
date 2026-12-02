---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a `let code: Binding<String>` prop passed where a binding is wanted (`InputOtp(code)`, a
  child view's `Binding` prop) passes the binding, instead of its value (`code.value`), which
  kotlinc rejected. A `@Binding var` still reads its value.
