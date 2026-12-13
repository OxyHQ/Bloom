---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- BloomSocial's stories viewer plays a person's story from its start each time it turns to them, a video too (`StoryMedia(restart:)`
  seeks it to 0 with its bar), and previous on the very first story starts its video again with the bar; a video left playing went on
  from where it was while its bar started over, and ended the story early. A video's bar waits for its own length and playback, never
  the video before it (a second video ran on the first one's length until its own came). The story holds still while the app is out
  of sight (`AppLifecycle`): a hidden tab came back to a bar already full and the next story.
