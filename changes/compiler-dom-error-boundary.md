---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws `ErrorBoundary`: the compiler gives its content to the runtime as one function, so the boundary builds it, catches an error thrown while it is built and builds it again on a retry. SwiftUI says B0960 for `ErrorBoundary` (a Swift view cannot fail while it draws) instead of calling a view the runtime does not have; Kotlin keeps drawing the content as it is, since Compose cannot catch what a subtree throws while it composes.
