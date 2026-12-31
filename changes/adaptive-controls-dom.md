---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: '`.environment(adaptiveControls, true)`'
---

- `.environment(adaptiveControls, true)` reserves 44 CSS px targets under a coarse pointer
  or below 768 CSS px. It aligns menu items, toolbar buttons, tabs and search fields, enlarges title and
  identity text, and keeps the solid button's foreground and fill paired over glass.
  Wide screens with a fine pointer retain compact sizing.
