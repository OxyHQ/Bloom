---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android glass now samples the screen's soft scroll edge and the gradients between stacked toolbar overlays.
  Replacing the scroller keeps those layers in their original order. A control that moves, rotates or zooms back to its
  resting position now samples its original backdrop again.
- Android toolbar menu buttons pick up the photo or theme behind them as soon as the screen opens, even when
  the menu button is hosted in a separate Compose view. A separate dialog keeps its own backdrop.
