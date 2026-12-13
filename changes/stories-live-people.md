---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- BloomSocial's stories viewer shows its people as the app has them now (`storyLive`: the tray, a profile's ring and a tile hand it
  the people it opened with, each as they are now): a story deleted from the "…" menu leaves the viewer, a reveal unlocked shows,
  and a person left with no story (their last deleted, a mute) is stepped past, or the viewer closes. It kept a copy taken when it
  opened, so a deleted story went on playing. Seen marks and hearts made while it is open change nothing it draws (`storyKept`).
- The story holds still while its "…" menu is open, so the action chosen is the story's it was opened on; send is drawn only when
  the app shares (`onShare`); a link or a mention pressed closes the viewer before the app goes there, as a shared post does,
  instead of opening the page behind the viewer's sheet.
