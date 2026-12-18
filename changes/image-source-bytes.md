---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`imageSource(bytes:mimeType:)`, `imageSource(base64:mimeType:)`, `base64Encoded(_:)`'
---

- `imageSource(bytes: [Int], mimeType:)` and `imageSource(base64:mimeType:)`: an image's source made of bytes in memory (a picture
  generated or received before it has an address, an attachment not yet uploaded), a `data:` URL that `Image(…)` draws on the web,
  Android and iOS as any other source. `base64Encoded(_ bytes: [Int])` is the standard library's one standard base64 encoder (with
  padding), public beside `base64URLEncoded`; BlurHash's and HTML's private copies are gone.
