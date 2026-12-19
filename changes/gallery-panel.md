---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`import GalleryPanel`'
---

- BloomUI's `GalleryPanel` (`import GalleryPanel`): the kit's `AiChatGalleryPanel` ported from its code to Bloom, so the web, Android
  and iOS draw it from one source. A chat workspace's wall of generated pictures in balanced columns (`distributeGenerations`), the
  fresh ones at the head of the first, each at its own aspect ratio with its download and more actions and its prompt on the media
  scrim; a press lifts a picture into a full-width row above the wall (`docs/gallery-panel.mdx`).
