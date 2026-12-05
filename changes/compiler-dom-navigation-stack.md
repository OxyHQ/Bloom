---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM build draws `NavigationStack`, `push`, `replace`, `dismiss` and `href`: a stack of screens over the
  browser's history, each at the path of its `Routable` case, with Back in the top toolbar of a pushed
  screen that has a `.title`. `tabs:`, `sheets:` and `action:` are not drawn yet.
