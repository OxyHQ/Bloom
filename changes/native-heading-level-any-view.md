---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: `.headingLevel(n)` on a view is `semantics { heading() }` (`.bloomRole(AccessibilityRole.header)`; Compose has no level),
  where the Kotlin backend passed a `headingLevel` argument `Text` does not take.
