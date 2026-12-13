---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A paging list's reels beside the front put their first frame on screen before they slide in: a warm player plays muted, unseen by the
  app (no `isPlaying`, no sound, no media session), until the browser presents a frame (`requestVideoFrameCallback`, else `loadeddata`)
  and pauses there. Chrome on Android composites a paused off-screen video only once it is in view, so each reel showed its poster and
  swapped it for the video on screen. The page then plays from the same element, with no new source and no `load()`.
- A video view drawn again in a paging list no longer lets its warm player go twice (its cleanup, then the list's word that it left): the
  second release took the hold of the view drawn in its place, which gave its decoder up and showed its poster again.
