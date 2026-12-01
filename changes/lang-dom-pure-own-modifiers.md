---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- The DOM runtime's own modifiers (`m$title`, `m$presented`, `m$readOnly`…) are `@__PURE__`, so a
  page bundles only the ones it calls: before, every page carried all of them.
