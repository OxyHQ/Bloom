---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- BloomSocial's `StoryHighlights` plays a person's highlights one after another, as Instagram's: the last story of one goes on into
  the next (the tray's cube or slide), back from the first goes to the previous one's last, a swipe turns between them, and it closes
  after the last. The app hands it every highlight's stories it has read (`reels`, reading the one in front and its neighbours:
  `storyHighlightsToRead`); `StoryViewer(waiting:)` stops on a highlight still being read and shows its skeleton until it comes.
