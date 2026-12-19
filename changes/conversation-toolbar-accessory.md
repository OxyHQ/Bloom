---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: '`conversationToolbar(…, accessory: View?)`'
---

- `conversationToolbar(…, accessory:)`: a row under the conversation's top toolbar, part of the bar (the toolbar's `.accessory`), drawn
  only when it is given, so a thread's find bar or its turn list sits there; before, the function returned a `View` that `.accessory`
  could not be chained on (B0501).
