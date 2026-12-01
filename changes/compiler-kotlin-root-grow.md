---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- **On Kotlin, a view whose body's root grows now grows in the caller's stack.** In a view like
  `VStack { … }.grow()` (React Native's root `flex: 1`), the root's `.grow()` used to be dropped on
  Kotlin, because Compose's weight belongs to the caller's row or column, and the view's own
  function is not in that stack. Now a call to that view in a row or column passes the weight in,
  unless the call sizes the view itself (`.grow()`, `.shrink(…)`). Profile's media grid relies on
  this.
