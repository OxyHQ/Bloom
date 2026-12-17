---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'bottomAccessoryShow'
---

- The DOM's bottom bars draw the view shown from anywhere (`bottomAccessoryShow`, `bottomAccessoryHide`: `bottom-accessory.ts`) in their
  accessory, each bar building it in its own scope; a panel's bar (`.inPanel()`) draws none.
