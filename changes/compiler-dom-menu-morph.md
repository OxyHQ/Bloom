---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- A `Menu`, `Submenu`'s panel and a select open on the DOM as one surface that goes from the trigger's rectangle and corner to their own (the
  Compose runtime's `surfaceMorph`): 340ms open, 300ms close, the trigger fading in place over the first third, the rows entering over
  0.45..0.85 and leaving first on close. Reduced motion keeps the fade and scale.
