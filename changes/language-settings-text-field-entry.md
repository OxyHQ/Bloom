---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- The language's `SettingsTextField` node, which no runtime drew (B0960 on the web, nothing on Android or iOS), is gone from the spec:
  the name is BloomUI's `SettingsDialog` module's view (`import SettingsDialog`).
