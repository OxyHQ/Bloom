---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- SwiftUI: a select's choices written as records (`SettingsSelect(title, binding, [{ value, label }, …])`, BloomUI's
  preferences) are the runtime's `SettingsChoice`.
