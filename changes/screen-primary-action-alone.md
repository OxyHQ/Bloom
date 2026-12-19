---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'visibility: .alone'
---

- `ScreenPrimaryAction(…, visibility: .alone)`: an action drawn only while its screen's panel is alone (below `lg`), as the kit's
  `primaryActionVisibility="alone"`; a split's Map/List switch is not drawn at the panel's foot where both panels show. `.always` stays
  the default.
