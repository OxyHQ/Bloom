---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A video in full screen stays in full screen when its source changes in place (autoplay's next video, a suggestion opened from
  it), as YouTube's does: on the DOM full screen is the player's own box, which a new source keeps (only its `<video>` and its
  metadata change, the up-next card is inside it), and an autoplaying video on screen plays the new source at once; on Android full
  screen and the "on screen" of `.autoplay()` belong to the view, not to one player, and the landscape turn holds until the new
  video's shape is known; on iOS a `Video(url:)` given another address takes a player of its own in the same view (its full screen
  kept) and plays it when the one before was playing.
