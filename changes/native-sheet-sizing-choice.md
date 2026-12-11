---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: a sheet's `.sizing(cond ? .fill : .content)` (either way round) fills its room while the condition holds, as the web
  already drew it; it failed the Android build ("a native sheet sizing other than fill, content or fullScreen"), which stopped
  Mention's APK at its "Add to highlight" sheet.
