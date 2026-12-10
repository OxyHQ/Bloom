---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The DOM's bare bottom bar plate and the ambient background follow the scheme in scope (`.colorScope`, the page), not the system's: the plate is a
  `light-dark()` of the bar's own `color-scheme`, and the ambient's blend is an inherited property each scheme scope sets, so a dark-scoped screen in a
  light app (or the reverse) draws its own. `theme-cascade-guard.test.ts` fails a node rule keyed on `prefers-color-scheme`.
