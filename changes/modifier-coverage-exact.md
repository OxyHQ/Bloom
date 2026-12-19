---
package: '@oxy.so/bloom-language'
bump: patch
section: Added
existing: unchanged
---

- The DOM runtime's `forgetUnusedWarnings()` forgets the warnings `Bloom DOM: .x() does nothing on this node` already given, so a
  harness that mounts many views (the modifier coverage guard's) reads each view's own: the runtime warns once a page for each
  modifier and kind of node.
- `.inPage()` is declared as meaning something on iOS alone: a top toolbar is its page's own on the web and Android, and only iOS
  has a system bar to draw Bloom's in place of.
