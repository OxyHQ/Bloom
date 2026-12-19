---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`PhotoPicker.pick(limit: none, filter: .images)`'
---

- `PhotoPicker.pick(limit:filter:)`: `limit: none` picks as many as the person chooses, and `filter: .images` (`.videos`) offers only
  photos (videos) from the library: Android's `PickVisualMedia.ImageOnly` (`VideoOnly`), iOS's `PHPickerFilter`, the web's
  `accept`. The default stays one item, photos and videos.
