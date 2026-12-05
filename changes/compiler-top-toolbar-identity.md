---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin top toolbar draws the title block of the design's chat headers: `.titleVisual { … }` (an avatar or a
  cluster of them), `.titleLayout(.stacked)` (the visual above the label, hung from the row's top) and
  `.titleAppearance(.capsule)` (the label in a glass island 24 round that rises over the centred visual's foot),
  with `.titleAlign(.center)`. `TopToolbar` takes the three as modifiers in the spec, the React host passes them to
  Bloom's `TopToolbar`, and the typed views have them.
