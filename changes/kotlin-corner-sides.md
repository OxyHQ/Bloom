---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Kotlin: a view whose first `.corner` names a side (`.corner(.sm, .leading).corner(.none, .trailing)`) compiles; its corners
  started as `CornerRadii(0.dp)`, and an app's file has no `dp` import.
