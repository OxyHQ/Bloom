---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- The Swift backend keeps pure functions callable from module-level constants when comments or
  strings mention a view, a task or a main-actor function. Calls inside string interpolations
  still inherit the required isolation.
