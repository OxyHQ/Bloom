---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- BloomSocial's stories viewer shows the people as they were when it opened: `StoriesTray` and `StoryRingButton` hand it a copy
  taken at the press, so an app's seen marks and hearts while it is open no longer draw the story in front again (its bar started
  over at each mark and a held story was let go); the heart answers at once from the viewer itself (`storyLiked`). The reply field
  takes what the reaction, heart and send buttons leave (it pushed them out of the row on a phone and in the wide card). The docs
  say how to keep the tray in place: a branch on a value read anew each time draws a new tray and closes its viewer.
