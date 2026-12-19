---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
existing: changed
opt-in: 'import MessageMedia (its FileMessage and StickerMessage replace the removed nodes)'
---

- The language's `FileMessage` and `StickerMessage` nodes and the `fileMessageStyle` token set, which no platform drew (B0960), are
  gone from the spec: the names are BloomUI's `MessageMedia` module's views (`import MessageMedia`), whose arguments replace the
  nodes' modifiers.
