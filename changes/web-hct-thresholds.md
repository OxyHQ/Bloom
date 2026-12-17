---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
existing: unchanged
---

- The web colour engine derives its 255 sRGB boundaries once from the same
  transfer function as the colour channels, saving about 2.7 KB compressed.
