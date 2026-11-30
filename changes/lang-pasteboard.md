---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The standard library's `Pasteboard` (UIKit's `UIPasteboard.general`):
  `await Pasteboard.general.setString(text)`, `await Pasteboard.general.string()` (`String?`)
  and `hasStrings()`, Bloom's own on every platform with no Expo module: Android's
  `ClipboardManager` and iOS's `UIPasteboard` through Bloom's native module `BloomPasteboard`,
  and the web's `navigator.clipboard`. A test or a server keeps it in memory. During a port, an
  app on React Native without Bloom's native layer hands its own clipboard to
  `Pasteboard.install(clipboard)`. It replaces `expo-clipboard` in migrated `.bloom` files.
- The native interface is its own std file (`PasteboardNative.bloom`), which no module imports: the
  native sidecar calls its bridge, so a web build (the DOM renderer's included) carries no
  TurboModule.
