---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Performance
---

- The TypeScript backend writes a chain of two modifiers or more as one node,
  `endModifiers(beginModifiers(node, $mods0).onPress(f).label(l))`, and each run of constant
  modifiers as a module constant (`const $mods0 = modifierList(…)`). A rebuild allocates only the
  modifiers whose arguments change. A closure that reads only its own parameters and module names
  (`.when(.pressed) { $0.opacity(0.8) }`) now counts as constant, so a chain holding one can be a
  module constant too.
