---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: a top toolbar with a stacked title (`.titleLayout(.stacked)`: a portrait over the name, BloomUI's `conversationToolbar`) keeps
  the content clear of the title. The title hangs below the toolbar's row and the screen's band ignored it, so in a short conversation
  the first day label rested behind the name's capsule. The title now tells the screen its height and the band reaches its foot
  (`topToolbarRoom`, held by `tests/jvm/TopToolbarRoomConformance.kt`), as the web's toolbar foot already did.
