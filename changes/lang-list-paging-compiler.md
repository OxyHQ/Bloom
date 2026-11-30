---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.scrollTargetBehavior(.paging)` and `.scrollPosition(id:)` on `VirtualList`. A typed object's
  field may be a `binding` (`id: $current`): anything else there is B0201, as for a node's
  binding argument. `.scrollPosition`'s holds an optional id, as SwiftUI's: a binding of a
  `String` is B0201 (the list has none until a row settles).
