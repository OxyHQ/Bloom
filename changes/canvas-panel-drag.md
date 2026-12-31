---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
existing: changed
approved: 'the owner, 2026-12-31: let canvas inspectors follow a downward swipe continuously and keep shared toolbar transitions stable'
---

- `CanvasPanels` follows the finger below its resting height. `PanelScroll`
  hands off a downward pull at the start of its content. Supply `onShow`
  to drag an inspector open again from its summary. Custom scroll views
  can use `CanvasPanelContent` for the same gesture.
- On Android, a column respects the explicit height of a `.shrink(.never)`
  child inside a smaller clipping window. `TabContent` starts each fade at
  the correct frame and switches immediately with reduced motion.
