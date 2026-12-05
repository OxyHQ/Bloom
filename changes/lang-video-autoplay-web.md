---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `Video(url:).autoplay()` plays on the web. The pool made the player and called `play()` before
  expo-video's web view had mounted its `<video>`, so the video sat on its first frame with its
  poster gone. A view that draws a player asked to play now plays it once it has mounted it.
