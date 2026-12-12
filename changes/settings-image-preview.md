---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `SettingsImagePreview(image:aspectRatio:)` (BloomUI's `SettingsDialog` module, `import SettingsDialog`): a settings row's picture of
  the image it sets (a profile's banner, a cover), at the row's end as a profile photo's row wears its `Avatar`. As tall as that avatar
  (40), as wide as `aspectRatio` makes it, the image cropped to fill it with a hairline edge and corner 8; with no image, the muted fill
  and the image glyph. One `.bloom` source draws it on the web, Android and iOS.
