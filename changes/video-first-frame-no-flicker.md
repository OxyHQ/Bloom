---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `Video` keeps its poster until the video's first frame is on screen, in the same box with the same fit, so a reel never flashes empty or
  jumps in size as it starts. The web waits for the frame to be presented (`requestVideoFrameCallback`), not only decoded: Chrome on Android
  showed the empty box for up to a sixth of a second as a Clips reel slid in. Android fits the picture to its shape in the same step the
  poster goes: a page prepared beside the one in front showed its first frame squeezed to the screen until it played. A video's poster draws
  no placeholder fill of its own on Android.
- A paging list tells its page in front once the scroll rests on it (the web's `scrollend`), as Android's pager tells its settled page: the
  page that plays and the warm ones beside it change after the swipe, never in a frame of it. Android's pager snaps as Reels does (a page
  rests in about a quarter of a second, and its video starts then).
- The web's players reuse their `<video>` elements: one given up is taken by the next player, with nothing of the last one's left. On
  Android a paging list's warm pages load nothing ahead while Data Saver is on over a metered network, as the web's do for Save-Data.
