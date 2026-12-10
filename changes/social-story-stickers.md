---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- BloomSocial's stories draw Instagram's sticker set, the same in an app's editor and in the viewer (`StoryOverlayContent`):
  styled words (`StoryTextStyle`: six faces, three backgrounds, alignment), a tag, a place, a picture or a print that develops
  (`StoryPhotoFrame.polaroid`), a GIF, an emoji that reacts, the author's picture, a poll, an emoji slider, a question, a countdown,
  "Add yours" and a reveal card, and a drawing (`StoryDrawingView`, `StoryStroke`). The reader's acts and the author's results go
  through the app's `storyStickerActions` (its `state` read live). A story not revealed is drawn blurred until the reader writes
  (`StoryItem.revealed`, `blur`), names its sticker in the author row (`attribution`), plays its song's snippet
  (`StoryMusic.previewUrl`) and may fade its colour into a second (`backgroundEnd`); ✕ sits beside ⋯ on phones too.
- An editor's canvas math (`StoryCanvas.bloom`): `storyCanvasMoved` (kept on the frame, snapped to the middle with its guide),
  `storyCanvasPinched` (sized 0.2 to 5, square turns snapped), `storyCanvasOverTrash`, `storyStrokePath`, `storyStrokeCaps`,
  `storyStrokeAppending`, `storyStrokesErased`.
