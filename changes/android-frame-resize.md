---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- On Android, an animated frame with a fixed width and height draws its current size on the first pass. Its content no longer flashes at the destination before the motion starts. A nested frame grows with the space its parent gives it.
