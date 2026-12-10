---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Video(…).endScreen([VideoUpNext(title:poster:)])` and `.onEndScreen { index in … }`: at the end of a video with Bloom's controls,
  when no next video counts down (the autoplay switch off, its Cancel pressed, or the sleep timer set to the end), the app's
  suggestions over the picture's scrim, YouTube's end screen: two on a phone's player (under 600 wide) and four on a wider one, each
  its poster and title, a press that runs `.onEndScreen` with its place in the list, and the replay under them. On the DOM and Android;
  iOS keeps them.
