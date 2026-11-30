---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- The chrome is no longer part of the core renderer. This covers the command palette, the
  settings, the sidebar, the rail, the page footer, and the layout family's toolbar, auto-hide
  bar, resize handle and sticky section. Each family's module (`chrome/<family>.ts`) makes its
  nodes and registers its host as a control, beside its constructors. A view that makes no
  chrome node loads neither these hosts nor the Bloom components they draw (`settings-modal`,
  `command`, `sidebar`, `rail`, `page-footer`) once the web build tree-shakes. The root exports
  the same names, and every node draws as before. A test walks the core renderer's imports on
  every platform and fails if one of these hosts or families is reachable from it.
