---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.sharedElement(id)`: a view that is the same thing on two screens (a post's video in the feed and its page's player) moves between
  them as the stack changes screen, its box, corner and clip on one curve, and back the same way. The web names the pair for the change
  (View Transitions; FLIP without them) and draws only the live picture when both ends show the same `<video>`, so a video plays on with
  no frozen frame, poster or cross-fade. Android draws it above both screens on the push's own progress (interruptible, following the
  predictive back gesture) while the pushed screen fades in; SwiftUI zooms the pushed screen out of it (iOS 18). Reduced motion changes
  the screen at once.
- One player is one playback wherever it is drawn: on Android the newest view of a `VideoPlayer` takes the same media3 player from the
  view that had it (any player, not only a kept one), with its source, position and buffer, showing that view's last frame until its
  own surface has the next one; the view it left gets it back as the newer one goes. A playing player's decoder let go by its view is
  kept for the next view of it for a moment (a paging list composes its page a frame later), and a view whose surface is not there yet
  leaves the decoder drawing where it drew (media3 released its codec when its surface was cleared). A view another one shows the player
  for no longer pauses it for being covered or off screen. On the web the view that takes the `<video>` says again how it sounds and
  loops, and a covered screen leaves the video of a shared view the change moves playing.
- Android: a pushed screen's slide starts once the screen has been composed and drawn (two frames), so a long first frame no longer
  makes it leap past its beginning.
- BloomUI's `MediaPlayers.shared.player(id, url:)` (MediaParts): one `VideoPlayer` per video for the app, so the feed, a watch page and
  a reel draw the same playback.
