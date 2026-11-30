---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The standard library's `Pasteboard` (UIKit's `UIPasteboard.general`):
  `await Pasteboard.general.setString(text)`, `await Pasteboard.general.string()` (`String?`)
  and `hasStrings()`. Android and iOS use expo-clipboard, required where it is first used, and
  the web uses `navigator.clipboard`. A test or a server keeps it in memory. It replaces
  `expo-clipboard` in migrated `.bloom` files.
