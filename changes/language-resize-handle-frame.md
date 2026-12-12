---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `ResizeHandle` takes `.frame` (the room between its panes), and the DOM and Kotlin backends draw it and its `.onResizeStart`,
  `.onResizeEnd` and `.onNudge` (B0960 and the Compose backend's report are gone for it).
