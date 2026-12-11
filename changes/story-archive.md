---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- BloomSocial's `StoryArchive(owner:items:)`: a person's story archive as Instagram's, the grid of small 9:16 cards `StoryPicker`
  draws (now `StoryCardGrid` and `StoryGridCard`, shared by both) with no check, a press opening the viewer at that story and turning
  on through the newer ones in the order they were posted (`storyArchiveReel`), with no reply field; its "…" menu is the app's.
