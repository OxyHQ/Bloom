---
package: '@oxy.so/bloom-language'
bump: minor
section: Fixed
---

- The DOM runtime's top toolbar screen keeps a viewport that is not a scroll under the toolbar (its fade and blur are
  for content that runs under it), `.frame(maxWidth:)` is a flexible frame (as wide as its parent offers up to its
  maximum, centred), and a navigator over an enum of plain cases gives the program names.
