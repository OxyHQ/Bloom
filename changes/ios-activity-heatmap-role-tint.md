---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
opt-in: '`ActivityHeatmap(…).emptyTint(role)` on iOS'
---

- iOS: `ActivityHeatmap(…).emptyTint(role)` of a colour role value builds its colour from the role's name, as a Shape's `.fill(role)`
  does: BloomUI compiled on macOS again ("no exact matches in call to initializer", the iOS apps job on main after #2354).
