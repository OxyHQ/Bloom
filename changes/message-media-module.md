---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'import MessageMedia: FileMessage, StickerMessage'
---

- BloomUI's `MessageMedia` module (`import MessageMedia`): `FileMessage(name:, mimeType:, tone:, style:, transfer:, progress:, failed:,
  onPress:, onDownload:, onCancel:, onRetry:)`, a file in a message with its kind's coloured disc and glyph, its name and
  "2.4 MB · PDF" meta line and its transfer, and `StickerMessage(source:, animation:, size:, label:, sending:, failed:)`, a sticker with
  no surface, ported from the kit's message media and drawn on the web, Android and iOS from one source; `fileKindFor`,
  `fileTypeLabel` and `fileMetaLine` are its rules. Glyphs `.fileSlides`, `.fileZip` and `.fileAudio` (Material) join the set.
