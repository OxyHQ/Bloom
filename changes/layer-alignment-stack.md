---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- On the web, a label placed with `.layerAlignment(x:y:)` after an image or a gradient in a `ZStack`
  now paints above it, following the order of the layers.
