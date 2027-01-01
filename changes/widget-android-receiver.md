---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'app.widgets[].androidReceiver'
---

- A widget can keep its existing Android receiver class when migrating to Bloom. Set
  `androidReceiver` to its fully qualified class name to preserve launcher placements.
  Widgets that omit it keep their generated class names.
