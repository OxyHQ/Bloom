---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '.onToolbarRoom'
---

- `.onToolbarRoom` on Android: a top toolbar's action is told the width the trailing controls give it (`Modifier.bloomOnToolbarRoom`),
  none outside a toolbar's actions; it was reported as not drawn. BloomUI's `ToolbarActions` folds by it on Android as on the web.
