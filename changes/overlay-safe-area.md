---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
opt-in: '.topToolbarPlacement(.overlay)'
---

- On Android the first view under an overlaid toolbar extends behind the status bar and camera cutout
  regardless of toolbar tone. Controls and pinned rows retain their safe area.
