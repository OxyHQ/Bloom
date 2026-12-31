---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Swift's `Task.run` preserves the callback's actor when targeting iOS 17
  or macOS 14 without requiring newer runtime type metadata.
