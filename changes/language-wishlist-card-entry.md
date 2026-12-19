---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Compatibility
existing: unchanged
---

- The language's `WishlistCard` node, which no runtime drew (B0960 on the web, nothing on Android or iOS), is gone from the spec: the
  name is BloomUI's `Listing` module's view (`import Listing`).
