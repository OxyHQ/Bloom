---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- BloomSocial's stories draw their overlays as Instagram's do, on the web and Android alike: words are a caption (18, medium, white over a soft shadow, kept off the card's edges and lined up by where they sit across it, `storyOverlayAlignment`), a link is its glyph and label on a white card, and two new kinds join them: `music`, the song's sticker (its cover, title and artist, `StoryOverlay.subtitle`, on a white card), and `reply`, a reply the story answers (its author's picture beside their words on a dark bubble); a screen reader says each one's title and artist or author and words (`storyOverlayLabel`). Only the page in front loads its next item ahead, a picture or a video's still (`storyPreload`), so a neighbour's page no longer loads what follows its own.
