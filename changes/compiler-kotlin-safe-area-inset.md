---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The Kotlin backend draws `.safeAreaInset(edge, view, spacing)` on a `ScrollView`: the view is pinned at the
  edge and the content is inset by its measured height. Before, the call compiled and Gradle failed with
  `No parameter with name 'safeAreaInset' found`; the same modifier on another scroll, and `.safeAreaBar`,
  are now reported by the backend.
