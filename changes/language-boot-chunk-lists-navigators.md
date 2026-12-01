---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- A web bundle that tree-shakes keeps only the lists and navigators a page makes. `VirtualList` is
  a module of its own, and each list constructor declares its renderer, so a page with a
  `VirtualList` carries no row, `List` or selection bar renderer, nor the Bloom components they
  draw. `AppLayout`, `Stack` and `TabView` declare their hosts, so a `layout()` that draws a view
  (a `VStack`) carries no `AppShell`, tab pager or bottom bar. The subpaths are unchanged.
