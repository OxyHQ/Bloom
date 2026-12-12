---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- BloomSocial: a story's sticker model (their styles, states and actions, `STORY_RATIO`) is a file of its own,
  `StoryStickerModel.bloom`, with no view. `StoryModel` read it from the stickers' and the viewer's own files, so an app that only
  sets `storySharedActions` at its root loaded the story viewer, the stickers and their media with every page (Mention's shell
  7–12 KB smaller).
