---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `TabItem(…).icon(.name)` is drawn on Android, as the DOM draws it: the glyph before the label, 18 across and 6 from it, in the
  label's ink. Before, `bloom check --platform android` stopped at "the runtime's `TabItem` takes no `icon`", so an app's tabs had
  to drop their icons on every platform (Homiio's roommates).
