---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- On Android a `.when(…)` variant's background is drawn over the view's own, inside its corner, as the DOM's one element
  takes the variant's background in place of its own: a sidebar row's hover wash covers its resting fill (it was drawn
  under it).
