---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `navigate("/search", q: text, replace: true)`: `replace` is a Bool option, never a route parameter
  (no B0702). It is emitted as the runtime's third argument.
- The standard library's `canDismiss() -> Bool`: whether `dismiss()` has somewhere to go back to.
  On an expo-router app that registers no `NavigationStack`, `dismiss()` and `canDismiss()` are
  expo-router's `router.back()` and `router.canGoBack()`; before, they threw "no NavigationStack
  is mounted".
