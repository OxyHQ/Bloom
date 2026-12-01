---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `EmptyView()` (SwiftUI's): a view that draws nothing and takes no room, so a stack gives it no
  spacing either. It is the body of a view that only runs effects: its `.task`, `.onChange`,
  `.onAppear` and `.onDisappear` run as any body's do. It takes `.id()` and no other modifier.
