---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- Android: the top toolbar's edge effect (`.scrollEdge(.auto)` blur and `.always` scrim) is the band from the window's top to the foot of the toolbar's row, with no tail past it (the 12dp scrim tail and the 48dp blur tail are gone). Its ramp is a smoothstep of length `min(48dp, band)`, and the reading content comes back on the same curve. The bottom toolbar's edge is unchanged.
