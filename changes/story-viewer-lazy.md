---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- BloomSocial: the stories viewer loads when a story is opened. The tray, a ring, a tile, a highlight and the archive draw it with
  `import lazy` in a `Deferred` whose placeholder is the viewer's own waiting page (`StoryViewerPlaceholder`, in
  `StoryViewerFrame.bloom` with `STORY_REACTIONS`), so a page that only shows the rings or the covers no longer loads the viewer,
  its stickers and their media (Mention's profile 596 → 581 KB).
