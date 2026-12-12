---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Text(…).contentTransition(.numeric | .roll, value)` on the web (`content-transition.ts`; the DOM reported it unsupported), as SwiftUI plays it: a change rolls each character
  that changed (aligned from the end, as a number's places are; `.roll` the whole text), up when `value` rose and down when it fell,
  over the view's `.animation` timing or `roll`; the first text and reduced motion set it at once, and assistive tech reads the whole
  text once.
