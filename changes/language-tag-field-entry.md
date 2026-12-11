---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- The language's `TagField` node, which no runtime drew (B0960 on the web, nothing on Android or iOS), is gone from the spec with its
  own `.tagSuggestions`, `.allowsCreate`, `.onMaxReached` and `.normalize`: the name is BloomUI's `TagField` module's view
  (`import TagField`).
