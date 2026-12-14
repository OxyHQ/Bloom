---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
existing: changed
approved: "the owner, 2026-12-14: one Button base, so bloom check rejects a button made by hand in every app"
---

- `bloom check` rejects a button made by hand around a base of its own (B0500, an error): a pressable `Card`, stack or group whose face
  paints a disc or a pill (`.background`, `.border`, `.ring`, `.glass`, `.blur`) around a lone glyph or label, naming `Button(…).tint(…)`.
  A row spanning its list (`.frame(width: .full)`) and a tile that clips a picture (`.clipped()`, `.aspectRatio`) are content. The emoji
  sticker of a story (BloomUI social) is a Button in the inverse tint.
