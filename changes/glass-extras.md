---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The glass material moves only when asked (`glass-motion.ts`, `docs/glass-material.md`): on Chromium an island's rim bends what is behind
  it (a displacement map baked once per island size, added to the frost); while a glass control is pressed a soft light sits under the
  finger; a strip of light crosses an island once when it is pressed or appears in a toolbar; while the page scrolls the frost is the
  moving filter (half the blur, no lens) and at rest the material is identical. Reduced motion, less transparency, more contrast, forced
  colours and modest devices keep the plain glass.
