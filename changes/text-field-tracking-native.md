---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `.tracking()` on a `TextField` or a `SecureField` is drawn on Android (the field's `tracking` and `trackingPoints`, its words and its
  placeholder) and on iOS (the field reads the tracking its chain hands down), where Android refused it as unsupported.
